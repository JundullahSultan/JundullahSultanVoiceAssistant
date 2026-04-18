// vapiHandler.js
const Appointment = require("./model/Appointment");
const { Resend } = require("resend");

const resend = new Resend(process.env.RESEND_API_KEY);

// ─── Helpers ────────────────────────────────────────────────────────────────

function log(level, message, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta,
  };
  console[level === "error" ? "error" : "log"](JSON.stringify(entry));
}

function toolResult(toolCallId, result) {
  return { results: [{ toolCallId, result }] };
}

function validateBookingArgs(args) {
  const missing = ["caller_name", "date", "time"].filter((k) => !args[k]);
  if (missing.length) {
    throw new Error(`Missing required fields: ${missing.join(", ")}`);
  }
}

async function saveAppointment(args) {
  return Appointment.create({
    userName: args.caller_name,
    date: args.date,
    time: args.time,
  });
}

async function deleteAppointment(id) {
  try {
    await Appointment.findByIdAndDelete(id);
    log("info", "Appointment rolled back", { id });
  } catch (err) {
    log("error", "Failed to rollback appointment", { id, error: err.message });
  }
}

async function sendConfirmationEmail(args) {
  const { data, error } = await resend.emails.send({
    from: "Your AI Assistant <onboarding@resend.dev>", // Tip: Update to your verified domain later
    to: [process.env.NOTIFICATION_EMAIL],
    subject: `🎉 New AI Agent Consultation with ${args.caller_name}`,
    html: `
      <h2>You have a new consultation booked!</h2>
      <p>Your AI voice agent just scheduled a meeting with someone interested in getting their own AI agent.</p>
      <p><strong>Name:</strong> ${args.caller_name}</p>
      <p><strong>Date:</strong> ${args.date}</p>
      <p><strong>Time:</strong> ${args.time}</p>
    `,
  });

  // Resend returns a soft error object instead of throwing — treat it as a failure
  if (error) {
    throw new Error(`Resend API error: ${JSON.stringify(error)}`);
  }

  return data;
}

// ─── Tool Call Handlers ──────────────────────────────────────────────────────

async function handleBookAppointment(toolCall, res) {
  let args = toolCall.function.arguments;

  // 1. Safely parse inputs (LLMs sometimes output malformed JSON strings)
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch (parseError) {
      log("error", "JSON Parse failed", { error: parseError.message, args });
      return res.json(
        toolResult(
          toolCall.id,
          "Booking failed because I couldn't understand the format. Please politely ask the caller to repeat the date and time.",
        ),
      );
    }
  }

  // 2. Validate inputs
  try {
    validateBookingArgs(args);
  } catch (validationError) {
    log("error", "Validation failed", { error: validationError.message });
    return res.json(
      toolResult(
        toolCall.id,
        `Booking failed: ${validationError.message}. Please ask the user to provide the missing details.`,
      ),
    );
  }

  // 3. Check for conflicts
  const exists = await Appointment.exists({ date: args.date, time: args.time });
  if (exists) {
    log("info", "Slot already taken", { date: args.date, time: args.time });
    return res.json(
      toolResult(
        toolCall.id,
        `I'm sorry, but my creator's schedule is already booked on ${args.date} at ${args.time}. Could we look at a different time?`,
      ),
    );
  }

  // 4. Save to database
  let appointment;
  try {
    appointment = await saveAppointment(args);
    log("info", "Appointment saved", {
      id: appointment._id,
      date: args.date,
      time: args.time,
    });
  } catch (dbError) {
    log("error", "Database save failed", { error: dbError.message });
    return res
      .status(500)
      .json({ error: "Failed to save appointment. Please try again." });
  }

  // 5. Send email — if this fails, roll back the DB record
  try {
    const emailData = await sendConfirmationEmail(args);
    log("info", "Confirmation email sent", {
      emailId: emailData.id,
      appointmentId: appointment._id,
    });
  } catch (emailError) {
    log("error", "Email failed — rolling back appointment", {
      appointmentId: appointment._id,
      error: emailError.message,
    });

    await deleteAppointment(appointment._id);

    return res.json(
      toolResult(
        toolCall.id,
        `I'm sorry, I encountered an issue adding this to my creator's calendar. Please ask the caller to try again later.`,
      ),
    );
  }

  // 6. Everything succeeded
  return res.json(
    toolResult(
      toolCall.id,
      `Success! Let the user know that you have booked the consultation for ${args.caller_name} on ${args.date} at ${args.time} to discuss building their own AI agent, and that your creator has been notified.`,
    ),
  );
}

// ─── Main Webhook Handler ────────────────────────────────────────────────────

async function handleVapiWebhook(req, res) {
  const payload = req.body;

  try {
    const { message } = payload;
    if (!message) return res.json({ status: "ignored, no message" });

    // Tool Calls
    if (message.type === "tool-calls") {
      if (!message.toolCalls || message.toolCalls.length === 0) {
        return res.json({ status: "ignored, no tool calls" });
      }

      const toolCall = message.toolCalls[0];

      if (toolCall.function.name === "book_appointment") {
        return await handleBookAppointment(toolCall, res);
      }

      // Unknown tool — log and ignore gracefully
      log("info", "Unknown tool call received", {
        name: toolCall.function.name,
      });
      return res.json(toolResult(toolCall.id, "Tool not recognized."));
    }

    // End of Call Report
    if (message.type === "end-of-call-report") {
      log("info", "Call ended", { summary: message.summary ?? "N/A" });
      return res.json({ status: "received" });
    }

    res.json({ status: "received" });
  } catch (error) {
    log("error", "Unhandled error in webhook handler", {
      error: error.message,
      stack: error.stack,
    });
    res.status(500).json({ error: "Internal Server Error" });
  }
}

module.exports = { handleVapiWebhook };
