import nodemailer from "nodemailer";

export const transporter = nodemailer.createTransport({
  pool: true,
  maxConnections: 10,
  maxMessages: 100,
  rateLimit: 25,
  host: process.env.SMTP_HOST || "smtp.zeptomail.in",
  port: Number(process.env.SMTP_PORT) || 587,
  auth: {
    user: process.env.SMTP_USER || "emailapikey",
    pass: process.env.SMTP_PASS,
  },
  connectionTimeout: 8000,
  socketTimeout: 15000,
});

export async function dispatchInBatches<T>(
  items: T[],
  batchSize: number,
  taskFn: (item: T, index: number) => Promise<any>,
  delayBetweenBatchesMs: number = 50
): Promise<PromiseSettledResult<any>[]> {
  const results: PromiseSettledResult<any>[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const chunkResults = await Promise.allSettled(chunk.map((item, idx) => taskFn(item, i + idx)));
    results.push(...chunkResults);
    if (i + batchSize < items.length && delayBetweenBatchesMs > 0) {
      await new Promise((res) => setTimeout(res, delayBetweenBatchesMs));
    }
  }
  return results;
}

if (!process.env.SMTP_PASS) {
  console.warn("WARNING: SMTP_PASS is not set in environment variables.");
}

export function renderSimpleEmail(title: string, headerBg: string, headerColor: string, bodyContent: string) {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${title}</title>
</head>
<body style="font-family: Arial, sans-serif; background-color: #f4f4f4; margin: 0; padding: 20px;">
  <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e0e0e0;">
    <div style="background-color: ${headerBg}; padding: 20px; text-align: center; color: ${headerColor}; font-size: 22px; font-weight: bold;">
      ${title}
    </div>
    <div style="padding: 20px; font-size: 14px; color: #333; line-height: 1.5;">
      ${bodyContent}
      <br><br>
      Thanks,<br>
      <b>AspireMint Admin</b><br><br>
      <div style="text-align: center; font-size: 12px; color: #888;">Developed by Team AspireMint 😎</div>
    </div>
  </div>
</body>
</html>
  `.trim();
}

export function renderTable(rows: { label: string; value: string }[]) {
  const trs = rows.map(r => `
    <tr>
      <td style="padding: 10px; border: 1px solid #e0e0e0; font-weight: bold; width: 35%;">${r.label}</td>
      <td style="padding: 10px; border: 1px solid #e0e0e0;">${r.value}</td>
    </tr>
  `).join("");
  return `<table style="width: 100%; border-collapse: collapse; border: 1px solid #e0e0e0; margin: 15px 0;">${trs}</table>`;
}

export const sendOTPEmail = async (
  email: string, 
  name: string, 
  otp: string, 
  context: "LOGIN" | "PAYMENT" | "PASSWORD_RESET" | "EMAIL_CHANGE" = "LOGIN"
) => {
  let subject = `Security OTP: ${otp}`;
  let title = "Identity Verification";
  let headerBg = "#4f46e5";
  let intro = "Please use the following single-use code to authenticate.";

  if (context === "PAYMENT") {
    subject = `Payment Update Security OTP: ${otp}`;
    title = "Payment Details Update";
    headerBg = "#dc3545"; // Red for security alert
    intro = "You are attempting to update your payment details. Please use the following code to authorize this change.";
  } else if (context === "PASSWORD_RESET") {
    subject = `Password Reset OTP: ${otp}`;
    title = "Password Reset Request";
    intro = "You have requested to reset your password. Please use the following code.";
  } else if (context === "EMAIL_CHANGE") {
    subject = `Email Verification Code: ${otp} - AspireMint`;
    title = "Verify New Email Address";
    headerBg = "#0284c7"; // Blue/Sky
    intro = "You have requested to update the registered email address for your AspireMint account. Please use the verification code below to confirm this email.";
  }

  const body = `
    Hi <b>${name}</b>,<br><br>
    ${intro}
    ${renderTable([
      { label: "Security Code", value: otp },
      { label: "Valid For", value: "10 Minutes" }
    ])}
    If you did not request this, please ignore this email and secure your account immediately.
  `;
  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: email,
    subject,
    html: renderSimpleEmail(title, headerBg, "#ffffff", body),
  });
};

export const sendEmailChangeNotice = async (
  oldEmail: string,
  newEmail: string,
  name: string
) => {
  if (!oldEmail || !oldEmail.includes("@")) return null;

  const subject = "Security Alert: Account Email Address Changed - AspireMint";
  const title = "Account Security Alert";
  const headerBg = "#dc2626"; // Alert red
  const body = `
    Hi <b>${name}</b>,<br><br>
    The primary email address for your AspireMint account has been successfully changed.<br><br>
    ${renderTable([
      { label: "Previous Email", value: oldEmail },
      { label: "New Email", value: newEmail },
      { label: "Updated At", value: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST" }
    ])}
    All future order notifications, refund updates, and account communication will now be sent to <b>${newEmail}</b>.<br><br>
    <b>Did not request this change?</b> If you did not authorize this change, please contact our support team immediately.
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: oldEmail,
    subject,
    html: renderSimpleEmail(title, headerBg, "#ffffff", body),
  });
};

export const sendOrderStatusEmail = async (
  email: string,
  name: string,
  orderId: string,
  status: string,
  amount: number,
  note?: string
) => {
  if (!email || typeof email !== "string" || !email.includes("@")) {
    console.warn(`[sendOrderStatusEmail] Skipped sending email: invalid or missing recipient "${email}" for order ${orderId}`);
    return null;
  }

  const isApproved = status === "APPROVED" || status === "REFUND_APPROVED";
  
  let brandName = "Sponsor Brand";
  let productName = "Campaign Product";
  let productCode = "Code";
  let displayOrderId = orderId;

  try {
    const { Order } = await import("@/modules/order/order.model");
    const orderDoc = await Order.findOne({
      $or: [
        { aspireOrderId: orderId },
        { userOrderId: orderId }
      ]
    }).lean();

    if (orderDoc) {
      brandName = orderDoc.brandName || brandName;
      productCode = orderDoc.productCode || productCode;
      displayOrderId = orderDoc.userOrderId || orderDoc.aspireOrderId || orderId;
    }
  } catch (err) {
    console.warn("Could not load order details for status update email:", err);
  }

  const title = isApproved ? "Refund Approved" : "Review Rejected";
  const headerBg = isApproved ? "#28a745" : "#dc3545";
  const headerColor = "#ffffff";
  
  const intro = isApproved 
    ? "Your refund claim has been approved." 
    : "Your below order has been rejected.";

  const details = isApproved 
    ? [
        { label: "Order ID", value: displayOrderId },
        { label: "Brand", value: brandName },
        { label: "Product Code", value: productCode },
        { label: "Approved Amount", value: `₹${amount?.toLocaleString() || "0.00"}` }
      ]
    : [
        { label: "Order ID", value: displayOrderId },
        { label: "Reason", value: note || "Mismatched screenshot evidence" },
        { label: "Mediator", value: "System Specialist" }
      ];

  const body = `
    Hi <b>${name}</b>,<br><br>
    ${intro}
    ${renderTable(details)}
    ${!isApproved ? "Please log in to the portal and fill in the details correctly before resubmitting." : "Payment will be processed soon."}
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: email,
    subject: isApproved
      ? `✓ Refund Approved: Order ${displayOrderId}`
      : `Refund Rejected: Order ${displayOrderId}`,
    html: renderSimpleEmail(title, headerBg, headerColor, body),
  });
};

export const sendOrderCreationEmail = async (email: string, name: string, orderData: any, productImage?: string) => {
  const details = [
    { label: "Brand", value: orderData.brandName || "N/A" },
    { label: "Code", value: orderData.productCode || "N/A" },
    { label: "Order ID", value: orderData.userOrderId || "N/A" },
    { label: "Profile", value: orderData.reviewName || "N/A" },
    { label: "Order Amount", value: `₹${orderData.amount || 0}` },
    { label: "Mediator", value: orderData.mediatorName || "System Auto" }
  ];

  const body = `
    Hi <b>${name}</b>,<br><br>
    Your order has been received successfully. Details are as below:
    ${renderTable(details)}
    Thanks for participating in the campaign.
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: email,
    subject: `Order Logged: ${orderData.userOrderId}`,
    html: renderSimpleEmail("Order Received", "#ffc107", "#000000", body),
  });
};

export const sendRefundSubmittedEmail = async (email: string, name: string, orderData: any) => {
  const refundAmt = orderData.refundDetails?.expectedPayout !== undefined && orderData.refundDetails?.expectedPayout !== null
    ? orderData.refundDetails.expectedPayout
    : (orderData.amount || 0);

  const details = [
    { label: "Order ID", value: orderData.userOrderId || "N/A" },
    { label: "Brand", value: orderData.brandName || "N/A" },
    { label: "Product Code", value: orderData.productCode || "N/A" },
    { label: "Refund Amount", value: `₹${refundAmt?.toLocaleString() || "0"}` }
  ];

  const body = `
    Hi <b>${name}</b>,<br><br>
    Your refund form has been submitted successfully and is now pending verification.
    ${renderTable(details)}
    We will notify you once it has been verified.
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: email,
    subject: `Refund Form Submitted: ${orderData.userOrderId}`,
    html: renderSimpleEmail("Refund Form Submitted", "#17a2b8", "#ffffff", body),
  });
};

export const sendOrderPaymentEmail = async (email: string, name: string, orderId: string, paymentData: any) => {
  if (!email || typeof email !== "string" || !email.includes("@")) {
    console.warn(`[sendOrderPaymentEmail] Skipped sending email: invalid or missing recipient "${email}" for order ${orderId}`);
    return null;
  }

  let finalOrderId = paymentData.userOrderId || orderId;
  let finalBrandName = paymentData.brandName;
  let finalProductCode = paymentData.productCode;

  try {
    const { Order } = await import("@/modules/order/order.model");
    const orderDoc = await Order.findOne({
      $or: [
        { aspireOrderId: orderId },
        { userOrderId: orderId }
      ]
    }).lean();

    if (orderDoc) {
      finalOrderId = orderDoc.userOrderId || orderDoc.aspireOrderId || finalOrderId;
      finalBrandName = finalBrandName || orderDoc.brandName;
      finalProductCode = finalProductCode || orderDoc.productCode;
    }
  } catch (err) {
    console.warn("Could not load order details for payment email:", err);
  }

  if (!finalProductCode && paymentData.productName && paymentData.productName !== paymentData.reviewName) {
    finalProductCode = paymentData.productName;
  }

  const payer = paymentData.paidByName || "System Specialist";
  const amountStr = typeof paymentData.paidAmount === 'number'
    ? `₹${paymentData.paidAmount.toLocaleString()}`
    : `₹${paymentData.paidAmount || "0.00"}`;

  const details = [
    { label: "Order ID", value: finalOrderId },
    ...(finalBrandName ? [{ label: "Brand", value: finalBrandName }] : []),
    ...(finalProductCode ? [{ label: "Product Code", value: finalProductCode }] : []),
    { label: "Refund Amount", value: amountStr },
    { label: "Paid By", value: payer },
    { label: "Transaction ID", value: paymentData.transactionId || "System Auto-gen" },
    { label: "Payment Date", value: new Date(paymentData.paidAt || Date.now()).toLocaleString() },
  ];

  const body = `
    Hi <b>${name}</b>,<br><br>
    Great news! Your refund of <b>${amountStr}</b> has been successfully paid by <b>${payer}</b>.<br><br>
    The amount has been transferred to your registered payment method. Below are the transaction details:
    ${renderTable(details)}
    Log in to your AspireMint account to view your updated dashboard and order details.
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: email,
    subject: `✓ Refund Paid: ${amountStr} for Order #${finalOrderId} by ${payer}`,
    html: renderSimpleEmail("Refund Paid Successfully", "#28a745", "#ffffff", body),
  });
};

export const sendRefundReminderEmail = async (
  email: string, 
  name: string, 
  orderData: any, 
  milestoneDay: 15 | 20 | 25 = 20
) => {
  const baseUrl = process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "https://aspiremint.in";
  const targetId = orderData._id || orderData.aspireOrderId;
  const refundFormUrl = `${baseUrl}/app/refunds/fill/${targetId}`;
  const orderUrl = `${baseUrl}/app/orders/${targetId}`;

  const refundAmt = orderData.refundDetails?.expectedPayout !== undefined && orderData.refundDetails?.expectedPayout !== null
    ? orderData.refundDetails.expectedPayout
    : ((orderData.amount || 0) + (Number(orderData.lessAmount) || 0));

  const details = [
    { label: "Name", value: name || "Valued Shopper" },
    { label: "Order ID", value: orderData.userOrderId || orderData.aspireOrderId || "N/A" },
    { label: "Brand", value: orderData.brandName || "N/A" },
    { label: "Product", value: orderData.reviewName || orderData.productCode || "N/A" },
    { label: "Marketplace", value: orderData.marketplace || "N/A" },
    { label: "Order Amount", value: `₹${(orderData.amount || 0).toLocaleString()}` },
    { label: "Refund Amount", value: `₹${Number(refundAmt || 0).toLocaleString()}` },
    { label: "Order Date", value: new Date(orderData.createdAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) },
    { label: "Status", value: "Refund Form Pending" }
  ];

  let bannerHtml = "";
  let subject = "";
  let headerTitle = "";
  let headerColor = "";
  let headerTextColor = "#ffffff";
  let buttonText = "👉 Fill Refund Form Now";

  const orderIdDisplay = orderData.userOrderId || orderData.aspireOrderId || "Order";

  if (milestoneDay === 15) {
    headerTitle = "Friendly Reminder: Submit Refund Form";
    headerColor = "#0d6efd";
    headerTextColor = "#ffffff";
    subject = `ℹ️ Reminder (Day 15): Please Submit Refund Form for Order #${orderIdDisplay}`;
    buttonText = "👉 Submit Refund Form Now";
    bannerHtml = `
      <div style="background-color: #e7f1ff; border-left: 4px solid #0d6efd; padding: 14px 18px; margin: 15px 0; border-radius: 4px;">
        <strong style="color: #084298; font-size: 15px;">ℹ️ Friendly Reminder: 15 Days Passed</strong><br>
        <span style="color: #052c65; font-size: 13px;">
          It has been 15 days since your order form was filled, and your refund form has not been submitted yet. 
          Please fill and submit your refund form with your review or delivery screenshot so our verification team can approve your cashback payout smoothly.
        </span>
      </div>
    `;
  } else if (milestoneDay === 25) {
    headerTitle = "🚨 Final Notice: Refund Form Pending";
    headerColor = "#dc3545";
    headerTextColor = "#ffffff";
    subject = `🚨 Final Notice (Day 25): Urgent Refund Form Submission for Order #${orderIdDisplay}`;
    buttonText = "⚡ Submit Refund Form Immediately (Final Call)";
    bannerHtml = `
      <div style="background-color: #f8d7da; border-left: 4px solid #dc3545; padding: 14px 18px; margin: 15px 0; border-radius: 4px;">
        <strong style="color: #842029; font-size: 15px;">🚨 Final Notice: 25 Days Passed – Action Required</strong><br>
        <span style="color: #58151c; font-size: 13px;">
          It has been <b>25 days</b> since your order form was filled, and your refund form is STILL pending! 
          This is your <b>final reminder</b> before the refund claim window expires. Please submit your refund form right now to avoid cancellation of your cashback.
        </span>
      </div>
    `;
  } else {
    // 20 Days (Default)
    headerTitle = "Action Required: Fill Refund Form or Refund Will Be Rejected";
    headerColor = "#dc3545";
    headerTextColor = "#ffffff";
    subject = `⚠️ Urgent (Day 20): Fill Refund Form for Order #${orderIdDisplay} or Refund Will Be Rejected`;
    buttonText = "👉 Fill Refund Form Now";
    bannerHtml = `
      <div style="background-color: #fff3cd; border-left: 4px solid #dc3545; padding: 14px 18px; margin: 15px 0; border-radius: 4px;">
        <strong style="color: #842029; font-size: 15px;">⚠️ Urgent Notice: 20 Days Passed – Fill Refund Form Now!</strong><br>
        <span style="color: #58151c; font-size: 13px;">
          Dear <b>${name}</b>, it has been <b>20 days</b> since your Order Form was filled for Order <b>#${orderIdDisplay}</b>, and you still have not filled your Refund Form.<br><br>
          <b>Please fill and submit your Refund Form immediately, otherwise your refund will be rejected.</b>
        </span>
      </div>
    `;
  }

  const body = `
    Hi <b>${name}</b>,<br><br>
    ${bannerHtml}

    <b>Order Details:</b>
    ${renderTable(details)}

    <div style="text-align: center; margin: 28px 0;">
      <a href="${refundFormUrl}" style="background-color: #0d6efd; color: #ffffff; padding: 14px 28px; text-decoration: none; font-weight: bold; border-radius: 8px; font-size: 15px; display: inline-block;">
        ${buttonText}
      </a>
    </div>

    <p style="font-size: 12px; color: #666; line-height: 1.6;">
      Direct Form Link: <a href="${refundFormUrl}" style="color: #0d6efd;">${refundFormUrl}</a><br>
      View Order Page: <a href="${orderUrl}" style="color: #0d6efd;">${orderUrl}</a>
    </p>

    Please submit the form as soon as possible so our verification team can approve your payout.
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: email,
    subject,
    html: renderSimpleEmail(headerTitle, headerColor, headerTextColor, body),
  });
};

export const sendWelcomeEmail = async (email: string, name: string) => {
  const details = [
    { label: "Name", value: name },
    { label: "Email", value: email }
  ];

  const body = `
    Hi <b>${name}</b>,<br><br>
    Welcome to AspireMint! Your account has been successfully created.
    ${renderTable(details)}
    We are excited to have you on board.
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Admin" <info@aspiremint.in>`,
    to: email,
    subject: "Welcome Onboard! Your Account is Ready",
    html: renderSimpleEmail("Welcome", "#6f42c1", "#ffffff", body),
  });
};

export const sendWalletPayoutEmail = async (options: {
  email: string;
  name: string;
  amount: number;
  payerName: string;
  utr?: string;
  aspireMintId?: string;
}) => {
  const details = [
    { label: "Amount Paid", value: `₹${options.amount}.00` },
    { label: "Disbursed By", value: options.payerName },
    { label: "Payment Reference", value: options.utr || "Direct Wallet Payout" },
    { label: "AspireMint ID", value: options.aspireMintId || "N/A" },
    { label: "Status", value: "SUCCESSFUL / DISBURSED" },
  ];

  const body = `
    Hi <b>${options.name}</b>,<br><br>
    Great news! Your wallet withdrawal request of <b>₹${options.amount}</b> has been approved and disbursed by <b>${options.payerName}</b>.<br><br>
    ${renderTable(details)}
    The funds have been credited to your designated payment account. Keep sharing your invite link to earn more rewards!
  `;

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"AspireMint Rewards" <info@aspiremint.in>`,
    to: options.email,
    subject: `🎉 Payout Disbursed: ₹${options.amount} Transferred to Your Account!`,
    html: renderSimpleEmail("Payout Disbursed 🎉", "#10b981", "#ffffff", body),
  });
};
