const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema(
  {
    userName: {
      type: String,
      required: true,
    },
    // ENHANCEMENT: Capture how you will reach them (phone number or email)
    contactInfo: {
      type: String,
      required: false,
    },
    // ENHANCEMENT: Let the AI summarize what they want to build
    topic: {
      type: String,
      required: false,
    },
    date: {
      type: String,
      required: true,
    },
    time: {
      type: String,
      required: true,
    },
    // ENHANCEMENT: Track the lifecycle of the meeting
    status: {
      type: String,
      enum: ["scheduled", "completed", "cancelled"],
      default: "scheduled",
    },
  },
  { timestamps: true },
);

// Create a compound index so the COMBINATION of date and time is unique
appointmentSchema.index({ date: 1, time: 1 }, { unique: true });

const Appointment = mongoose.model("Appointment", appointmentSchema);

module.exports = Appointment;
