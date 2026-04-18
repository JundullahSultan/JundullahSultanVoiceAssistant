// server.js
require("dotenv").config();
const express = require("express");
const { handleVapiWebhook } = require("./vapiHandler"); // Import the handler
const connectDB = require("./config/db");

const app = express();
const PORT = 3000;

// Middleware to parse incoming JSON
app.use(express.json());

// 🌟 Look how clean this is!
// When a POST request hits /webhook, send it directly to your handler function.
app.post("/webhook", handleVapiWebhook);

connectDB();

// Start the server
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
