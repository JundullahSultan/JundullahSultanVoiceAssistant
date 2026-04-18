// server.js
require("dotenv").config();
const express = require("express");
const { handleVapiWebhook } = require("./vapiHandler"); // Import the handler
const connectDB = require("./config/db");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to parse incoming JSON
app.use(express.json());

// Serverless Database Connection Middleware
// This ensures we connect to the DB before hitting the webhook
app.use(async (req, res, next) => {
  await connectDB();
  next();
});

// Webhook endpoint
app.post("/webhook", handleVapiWebhook);

// Only listen locally. Vercel handles the routing in production.
if (process.env.NODE_ENV !== "production") {
  app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
}

// Export the app for Vercel
module.exports = app;
