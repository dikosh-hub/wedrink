/**
 * api/update-stock.js
 * Vercel Serverless Function — POST /api/update-stock
 *
 * Validates the incoming payload and appends a new transaction
 * row to the Google Sheet log.
 *
 * Expected JSON body:
 * {
 *   "item_name":        "Arabica Beans",
 *   "quantity":         50,
 *   "transaction_type": "Income"   // or "Expense"
 * }
 */

import { GoogleSpreadsheet } from "google-spreadsheet";
import { JWT } from "google-auth-library";

async function getAuthenticatedDoc() {
  const serviceAccountAuth = new JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  const doc = new GoogleSpreadsheet(
    process.env.GOOGLE_SHEET_ID,
    serviceAccountAuth
  );

  await doc.loadInfo();
  return doc;
}

/**
 * Returns a human-readable ISO timestamp in UTC.
 * e.g. "2025-07-15 14:32:00"
 */
function getNowTimestamp() {
  return new Date()
    .toISOString()
    .replace("T", " ")
    .substring(0, 19);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res
      .status(405)
      .json({ success: false, message: "Method Not Allowed" });
  }

  const { item_name, quantity, transaction_type } = req.body ?? {};

  // ── Input Validation ─────────────────────────────────────────────────────────
  const errors = [];

  if (!item_name || typeof item_name !== "string" || !item_name.trim()) {
    errors.push("item_name is required and must be a non-empty string.");
  }

  const parsedQty = parseInt(quantity, 10);
  if (isNaN(parsedQty) || parsedQty <= 0) {
    errors.push("quantity is required and must be a positive integer.");
  }

  const validTypes = ["Income", "Expense"];
  if (!validTypes.includes(transaction_type)) {
    errors.push(
      `transaction_type must be one of: ${validTypes.join(", ")}.`
    );
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: errors.join(" ") });
  }
  // ─────────────────────────────────────────────────────────────────────────────

  try {
    const doc = await getAuthenticatedDoc();
    const sheet = doc.sheetsByIndex[0];

    await sheet.addRow({
      timestamp: getNowTimestamp(),
      item_name: item_name.trim(),
      quantity: parsedQty,
      transaction_type,
    });

    return res.status(200).json({
      success: true,
      message: `Transaction logged: ${transaction_type} of ${parsedQty} unit(s) for "${item_name.trim()}".`,
    });
  } catch (error) {
    console.error("[update-stock] Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to log transaction. Check server logs for details.",
      error: error.message,
    });
  }
}
