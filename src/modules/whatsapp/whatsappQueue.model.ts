import mongoose, { Document, Model, Schema } from "mongoose";

export interface IWhatsAppQueue extends Document {
  phone: string;
  buyerName: string;
  message: string;
  eventType: string;
  orderId?: string;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  lastError?: string;
  sentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const WhatsAppQueueSchema = new Schema<IWhatsAppQueue>(
  {
    phone: { type: String, required: true },
    buyerName: { type: String, default: "Customer" },
    message: { type: String, required: true },
    eventType: { type: String, default: "ORDER_ALERT" },
    orderId: { type: String },
    status: {
      type: String,
      enum: ["PENDING", "SENT", "FAILED"],
      default: "PENDING",
      index: true,
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String },
    sentAt: { type: Date },
  },
  { timestamps: true }
);

// Auto-expire queue logs after 7 days to keep MongoDB M0 free-tier storage minimal
WhatsAppQueueSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

export const WhatsAppQueue: Model<IWhatsAppQueue> =
  mongoose.models.WhatsAppQueue ||
  mongoose.model<IWhatsAppQueue>("WhatsAppQueue", WhatsAppQueueSchema);
