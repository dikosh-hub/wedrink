/**
 * api/get-inventory.js
 * Vercel Serverless Function — GET /api/get-inventory
 *
 * Fetches all rows from the Google Sheet log and aggregates
 * total quantity per item (Income - Expense = current stock).
 */

import { GoogleSpreadsheet } from "google-spreadsheet";
import { JWT } from "google-auth-library";

/**
 * Initialise and authenticate the Google Spreadsheet client.
 * Reads credentials from environment variables so secrets never
 * touch the repository.
 */
async function getAuthenticatedDoc() {
  const serviceAccountAuth = new JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    // Vercel stores env vars with literal "\n"; replace them with real newlines.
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

export default async function handler(req, res) {
  // Only allow GET requests
  if (req.method !== "GET") {
    return res
      .status(405)
      .json({ success: false, message: "Method Not Allowed" });
  }

  try {
    const doc = await getAuthenticatedDoc();

    // Always work with the first sheet (index 0 = "Log" sheet)
    const sheet = doc.sheetsByIndex[0];
    const rows = await sheet.getRows();

    /**
     * Aggregate stock levels.
     * Expected sheet columns (case-insensitive headers):
     *   timestamp | item_name | quantity | transaction_type
     *
     * transaction_type must be either "Income" or "Expense".
     */
    const stockMap = {}; // { [itemName]: { total: number, lastUpdated: string } }

    for (const row of rows) {
      const itemName = row.get("item_name")?.trim();
      const quantity = parseInt(row.get("quantity"), 10);
      const transactionType = row.get("transaction_type")?.trim().toLowerCase();
      const timestamp = row.get("timestamp") || "";

      // Skip malformed rows
      if (!itemName || isNaN(quantity) || !transactionType) continue;

      if (!stockMap[itemName]) {
        stockMap[itemName] = { total: 0, lastUpdated: "" };
      }

      if (transactionType === "income") {
        stockMap[itemName].total += quantity;
      } else if (transactionType === "expense") {
        stockMap[itemName].total -= quantity;
      }

      // Track the most recent timestamp for the item
      if (timestamp > stockMap[itemName].lastUpdated) {
        stockMap[itemName].lastUpdated = timestamp;
      }
    }

    // Shape the response into a sorted array
    const inventory = Object.entries(stockMap)
      .map(([name, data]) => ({
        name,
        quantity: data.total,
        lastUpdated: data.lastUpdated,
        isLowStock: data.total < 5,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return res.status(200).json({ success: true, inventory });
  } catch (error) {
    console.error("[get-inventory] Error:", error);
    return res.status(500).json({
      success: false,
      message:
        "Failed to fetch inventory data. Check server logs for details.",
      error: error.message,
    });
  }
}
