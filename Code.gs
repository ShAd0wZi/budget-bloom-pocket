/**
 * ===================================================================
 * EXPENSE TRACKER - GOOGLE APPS SCRIPT COMPLETE BACKEND
 * ===================================================================
 * This script runs in Google Sheets and provides the full REST API
 * backend for the Ledgerly / Expense Tracker application.
 *
 * HOW TO DEPLOY:
 * 1. In your Google Sheet, go to Extensions > Apps Script.
 * 2. Delete any existing code in Code.gs and paste this entire file.
 * 3. Click "Deploy" > "New deployment".
 * 4. Select type: "Web app".
 * 5. Set:
 *    - Description: "Expense Tracker Backend API"
 *    - Execute as: "Me (your email)"
 *    - Who has access: "Anyone"  <-- CRITICAL for frontend fetch!
 * 6. Click "Deploy" and authorize access when prompted.
 * 7. Copy the "Web app URL" (ends in /exec).
 * 8. Paste that URL into the app's "Connect Google Sheet" modal or
 *    set VITE_APPS_SCRIPT_URL in your .env file!
 *
 * Supported Actions:
 * - ping: Health check
 * - init_database: Creates all 7 sheets, headers, styling, & default categories
 * - get_all_data: Returns expenses, budgets, recurring, splits, goals, categories, user
 * - get_expenses, add_expense, update_expense, delete_expense, batch_sync_expenses
 * - get_budgets, save_budget, delete_budget
 * - get_recurring, save_recurring, delete_recurring
 * - get_splits, save_split, settle_split, delete_split
 * - get_goals, save_goal, delete_goal, batch_sync_goals
 * - get_categories, save_category, delete_category
 * - get_user, sync_user
 * - migrateOldExpenses: One-click legacy sheet migration
 * ===================================================================
 */

// Sheet Names
var SHEETS = {
  EXPENSES: "expenses",
  BUDGETS: "budgets",
  RECURRING: "recurring",
  SPLITS: "splits",
  CATEGORIES: "categories",
  USERS: "users",
  GOALS: "goals"
};

// Default Categories matching frontend icons and colors
var DEFAULT_CATEGORIES = [
  { id: "food", user_id: "system", name: "Food & Drink", icon: "Utensils", color: "#F59E0B" },
  { id: "groceries", user_id: "system", name: "Groceries", icon: "ShoppingCart", color: "#10B981" },
  { id: "transport", user_id: "system", name: "Transport", icon: "Car", color: "#3B82F6" },
  { id: "shopping", user_id: "system", name: "Shopping", icon: "ShoppingBag", color: "#EC4899" },
  { id: "bills", user_id: "system", name: "Bills", icon: "Receipt", color: "#EF4444" },
  { id: "subscriptions", user_id: "system", name: "Subscriptions", icon: "RepeatIcon", color: "#8B5CF6" },
  { id: "entertainment", user_id: "system", name: "Fun", icon: "Film", color: "#8B5CF6" },
  { id: "health", user_id: "system", name: "Health", icon: "HeartPulse", color: "#14B8A6" },
  { id: "travel", user_id: "system", name: "Travel", icon: "Plane", color: "#06B6D4" },
  { id: "education", user_id: "system", name: "Education", icon: "GraduationCap", color: "#6366F1" },
  { id: "salary", user_id: "system", name: "Salary", icon: "Briefcase", color: "#22C55E" },
  { id: "gift", user_id: "system", name: "Gift & Family", icon: "GiftIcon", color: "#EC4899" },
  { id: "refund", user_id: "system", name: "Refund", icon: "RefundIcon", color: "#06B6D4" },
  { id: "carryover", user_id: "system", name: "Carry-over", icon: "CarryoverIcon", color: "#84CC16" },
  { id: "other", user_id: "system", name: "Other", icon: "CircleEllipsis", color: "#64748B" }
];

/**
 * Handle GET Requests
 */
function doGet(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(15000);
  try {
    var params = (e && e.parameter) || {};
    var action = params.action || "ping";
    var userId = params.user_id || params.userId || "default_user";

    var result = {};

    switch (action) {
      case "ping":
        result = { success: true, message: "Expense Tracker Backend API is live!", timestamp: new Date().toISOString() };
        break;

      case "init_database":
        initDatabase();
        result = { success: true, message: "Database initialized with all 7 sheets and default categories!" };
        break;

      case "get_all_data":
        result = {
          success: true,
          user: getUser(userId),
          expenses: getRows(SHEETS.EXPENSES, userId),
          budgets: getRows(SHEETS.BUDGETS, userId),
          recurring: getRows(SHEETS.RECURRING, userId),
          splits: getRows(SHEETS.SPLITS, userId),
          goals: getRows(SHEETS.GOALS, userId),
          categories: getAllCategories(userId),
          timestamp: new Date().toISOString()
        };
        break;

      case "get_expenses":
        result = { success: true, data: getRows(SHEETS.EXPENSES, userId) };
        break;

      case "get_budgets":
        result = { success: true, data: getRows(SHEETS.BUDGETS, userId) };
        break;

      case "get_recurring":
        result = { success: true, data: getRows(SHEETS.RECURRING, userId) };
        break;

      case "get_splits":
        result = { success: true, data: getRows(SHEETS.SPLITS, userId) };
        break;

      case "get_goals":
        result = { success: true, data: getRows(SHEETS.GOALS, userId) };
        break;

      case "get_categories":
        result = { success: true, data: getAllCategories(userId) };
        break;

      case "get_user":
        result = { success: true, data: getUser(userId) };
        break;

      default:
        result = { success: false, error: "Unknown GET action: " + action };
    }

    return createJsonResponse(result);
  } catch (err) {
    return createJsonResponse({ success: false, error: err.toString() });
  } finally {
    try { lock.releaseLock(); } catch(lErr) {}
  }
}

/**
 * Handle POST Requests
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(30000);
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      try {
        body = JSON.parse(e.postData.contents);
      } catch (err) {
        body = e.parameter || {};
      }
    } else if (e && e.parameter) {
      body = e.parameter;
    }

    if (typeof body !== "object" || body === null) {
      body = {};
    }

    var action = body.action || (e && e.parameter && e.parameter.action) || "ping";
    var userId = body.user_id || body.userId || (e && e.parameter && (e.parameter.user_id || e.parameter.userId)) || "default_user";
    body.user_id = userId;

    var result = {};

    switch (action) {
      case "ping":
        result = { success: true, message: "Expense Tracker Backend API is live!", timestamp: new Date().toISOString() };
        break;

      case "init_database":
        initDatabase();
        result = { success: true, message: "Database initialized with all 7 sheets and default categories!" };
        break;

      case "get_all_data":
        result = {
          success: true,
          user: getUser(userId),
          expenses: getRows(SHEETS.EXPENSES, userId),
          budgets: getRows(SHEETS.BUDGETS, userId),
          recurring: getRows(SHEETS.RECURRING, userId),
          splits: getRows(SHEETS.SPLITS, userId),
          goals: getRows(SHEETS.GOALS, userId),
          categories: getAllCategories(userId),
          timestamp: new Date().toISOString()
        };
        break;

      case "get_expenses":
        result = { success: true, data: getRows(SHEETS.EXPENSES, userId) };
        break;

      case "get_budgets":
        result = { success: true, data: getRows(SHEETS.BUDGETS, userId) };
        break;

      case "get_recurring":
        result = { success: true, data: getRows(SHEETS.RECURRING, userId) };
        break;

      case "get_splits":
        result = { success: true, data: getRows(SHEETS.SPLITS, userId) };
        break;

      case "get_goals":
        result = { success: true, data: getRows(SHEETS.GOALS, userId) };
        break;

      case "get_categories":
        result = { success: true, data: getAllCategories(userId) };
        break;

      case "get_user":
        result = { success: true, data: getUser(userId) };
        break;

      case "sync_user":
        result = upsertUser(body);
        break;

      // Expenses
      case "add_expense":
        result = addExpense(body);
        break;

      case "update_expense":
        result = updateExpense(body);
        break;

      case "delete_expense":
        result = deleteRowById(SHEETS.EXPENSES, body.id, userId);
        break;

      case "batch_sync_expenses":
        result = batchSyncExpenses(body.items || [], userId);
        break;

      // Budgets
      case "save_budget":
        result = saveBudget(body);
        break;

      case "delete_budget":
        result = deleteRowById(SHEETS.BUDGETS, body.id, userId);
        break;

      // Recurring
      case "save_recurring":
        result = saveRecurring(body);
        break;

      case "delete_recurring":
        result = deleteRowById(SHEETS.RECURRING, body.id, userId);
        break;

      // Splits
      case "save_split":
        result = saveSplit(body);
        break;

      case "settle_split":
        result = settleSplit(body.id, body.settled !== false, userId);
        break;

      case "delete_split":
        result = deleteRowById(SHEETS.SPLITS, body.id, userId);
        break;

      // Goals
      case "save_goal":
        result = saveGoal(body);
        break;

      case "delete_goal":
        result = deleteRowById(SHEETS.GOALS, body.id, userId);
        break;

      case "batch_sync_goals":
        result = batchSyncGoals(body.items || [], userId);
        break;

      // Categories
      case "save_category":
        result = saveCategory(body);
        break;

      case "delete_category":
        result = deleteRowById(SHEETS.CATEGORIES, body.id, userId);
        break;

      default:
        result = { success: false, error: "Unknown POST action: " + action };
    }

    return createJsonResponse(result);
  } catch (err) {
    return createJsonResponse({ success: false, error: err.toString() });
  } finally {
    try { lock.releaseLock(); } catch(lErr) {}
  }
}

/**
 * Helper to return clean JSON with CORS support
 */
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Initialize all 6 database sheets with headers, formatting & styling
 */
function initDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var schemas = [
    {
      name: SHEETS.EXPENSES,
      headers: ["id", "user_id", "date", "title", "amount", "currency", "category", "note", "payment_method", "type", "receipt_url", "created_at"]
    },
    {
      name: SHEETS.BUDGETS,
      headers: ["id", "user_id", "category", "month", "limit_amount", "currency"]
    },
    {
      name: SHEETS.RECURRING,
      headers: ["id", "user_id", "name", "amount", "currency", "frequency", "next_due", "category", "status"]
    },
    {
      name: SHEETS.SPLITS,
      headers: ["id", "expense_id", "payer_id", "participant_name", "amount_owed", "settled", "note"]
    },
    {
      name: SHEETS.CATEGORIES,
      headers: ["id", "user_id", "name", "icon", "color"]
    },
    {
      name: SHEETS.USERS,
      headers: ["id", "email", "name", "avatar_url", "default_currency", "pin_hash", "biometrics_enabled", "monthly_budget", "created_at", "updated_at"]
    },
    {
      name: SHEETS.GOALS,
      headers: ["id", "user_id", "name", "emoji", "target", "saved", "deadline", "created_at"]
    }
  ];

  schemas.forEach(function(schema) {
    var sheet = ss.getSheetByName(schema.name);
    if (!sheet) {
      sheet = ss.insertSheet(schema.name);
    }

    var lastRow = sheet.getLastRow();
    if (lastRow === 0) {
      sheet.appendRow(schema.headers);
      var headerRange = sheet.getRange(1, 1, 1, schema.headers.length);
      headerRange.setBackground("#1E293B"); // Slate dark
      headerRange.setFontColor("#FFFFFF");
      headerRange.setFontWeight("bold");
      headerRange.setHorizontalAlignment("center");
      sheet.setFrozenRows(1);
    } else {
      var lastCol = sheet.getLastColumn();
      if (lastCol > 0) {
        var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
          return String(h).trim().toLowerCase();
        });
        schema.headers.forEach(function(h) {
          if (existingHeaders.indexOf(h.toLowerCase()) === -1) {
            var nextCol = sheet.getLastColumn() + 1;
            var cell = sheet.getRange(1, nextCol);
            cell.setValue(h);
            cell.setBackground("#1E293B");
            cell.setFontColor("#FFFFFF");
            cell.setFontWeight("bold");
            cell.setHorizontalAlignment("center");
          }
        });
      }
    }
  });

  // Populate default categories if categories sheet only has headers
  var catSheet = ss.getSheetByName(SHEETS.CATEGORIES);
  if (catSheet.getLastRow() <= 1) {
    DEFAULT_CATEGORIES.forEach(function(cat) {
      catSheet.appendRow([cat.id, cat.user_id, cat.name, cat.icon, cat.color]);
    });
  }

  // Remove default "Sheet1" if empty
  var defaultSheet = ss.getSheetByName("Sheet1");
  if (defaultSheet && ss.getSheets().length > 1) {
    try {
      if (defaultSheet.getLastRow() === 0) {
        ss.deleteSheet(defaultSheet);
      }
    } catch(e) {}
  }

  return { success: true, message: "Database tables initialized successfully" };
}

/**
 * Get all rows for a sheet matching user_id (or system)
 */
function getRows(sheetName, userId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  var headers = data[0];
  var normalizedHeaders = headers.map(function(h) {
    return String(h).trim().toLowerCase().replace(/\s+/g, '_');
  });

  var userIdIndex = normalizedHeaders.indexOf("user_id");
  var payerIdIndex = normalizedHeaders.indexOf("payer_id");
  var results = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var matchesUser = true;

    if (userId && userId !== "all") {
      if (userIdIndex !== -1) {
        var rowUser = row[userIdIndex];
        matchesUser = (String(rowUser) === String(userId) || rowUser === "system" || !rowUser);
      } else if (payerIdIndex !== -1) {
        var rowPayer = row[payerIdIndex];
        matchesUser = (String(rowPayer) === String(userId) || !rowPayer);
      }
    }

    if (matchesUser) {
      var obj = {};
      for (var h = 0; h < headers.length; h++) {
        var rawHeader = String(headers[h]).trim();
        var key = normalizedHeaders[h];
        var val = row[h];

        if (val instanceof Date) {
          if (key === "month") {
            val = Utilities.formatDate(val, Session.getScriptTimeZone() || "GMT", "yyyy-MM");
          } else if (key === "date" || key === "deadline" || key === "next_due") {
            val = Utilities.formatDate(val, Session.getScriptTimeZone() || "GMT", "yyyy-MM-dd");
          } else {
            val = val.toISOString();
          }
        }

        obj[rawHeader] = val;
        obj[key] = val;
      }

      // Normalization for expenses:
      if (sheetName === SHEETS.EXPENSES) {
        if (!obj.title) {
          obj.title = obj.note || obj.description || "Expense";
        }
        if (!obj.note && (obj.description || obj["Description"])) {
          obj.note = String(obj.description || obj["Description"]);
        }
        if (!obj.payment_method && (obj["payment method"] || obj["Payment Method"])) {
          obj.payment_method = String(obj["payment method"] || obj["Payment Method"]);
        }
        obj.paymentMethod = obj.payment_method || "Card";
        obj.receipt = obj.receipt_url || "";
        if (!obj.id) {
          obj.id = "migrated_" + i + "_" + Utilities.getUuid().substring(0, 8);
        }
        if (!obj.user_id) {
          obj.user_id = userId || "default_user";
        }
        if (!obj.currency) {
          obj.currency = "USD";
        }
        if (!obj.created_at) {
          obj.created_at = obj.date ? String(obj.date) : new Date().toISOString();
        }
        obj.amount = Number(obj.amount) || 0;
        obj.synced = true;
      }

      // Normalization for splits:
      if (sheetName === SHEETS.SPLITS) {
        obj.person = obj.participant_name || obj.person || "";
        obj.amount = Number(obj.amount_owed !== undefined ? obj.amount_owed : obj.amount) || 0;
        obj.expenseId = obj.expense_id || obj.expenseId || undefined;
        obj.settled = (obj.settled === true || String(obj.settled).toLowerCase() === "true");
        obj.note = obj.note || "";
      }

      // Normalization for recurring:
      if (sheetName === SHEETS.RECURRING) {
        obj.nextDue = obj.next_due || obj.nextDue || "";
        obj.amount = Number(obj.amount) || 0;
      }

      // Normalization for goals:
      if (sheetName === SHEETS.GOALS) {
        obj.target = Number(obj.target) || 0;
        obj.saved = Number(obj.saved) || 0;
        obj.emoji = obj.emoji || "🎯";
        obj.name = obj.name || "Goal";
        if (obj.deadline) {
          obj.deadline = String(obj.deadline);
        }
        obj.createdAt = obj.created_at ? String(obj.created_at) : (obj.createdAt ? String(obj.createdAt) : new Date().toISOString());
      }

      results.push(obj);
    }
  }

  return results;
}

/**
 * Get user profile
 */
function getUser(userId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.USERS);
  if (!sheet) return null;

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return null;

  var headers = data[0].map(function(h) {
    return String(h).trim().toLowerCase().replace(/\s+/g, '_');
  });
  var idIndex = headers.indexOf("id");
  var emailIndex = headers.indexOf("email");

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var matchId = String(row[idIndex]) === String(userId) || (!row[idIndex] && userId === "default_user");
    var matchEmail = emailIndex !== -1 && userId && String(row[emailIndex]).toLowerCase().trim() === String(userId).toLowerCase().trim();
    if (matchId || matchEmail) {
      var user = {};
      for (var h = 0; h < headers.length; h++) {
        user[headers[h]] = row[h];
      }
      return user;
    }
  }

  // If only one user exists in the sheet, return that user as default
  if (data.length === 2) {
    var singleUser = {};
    for (var k = 0; k < headers.length; k++) {
      singleUser[headers[k]] = data[1][k];
    }
    return singleUser;
  }

  return null;
}

/**
 * Get all categories (system defaults + user customized)
 */
function getAllCategories(userId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.CATEGORIES);
  if (!sheet) return DEFAULT_CATEGORIES;

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return DEFAULT_CATEGORIES;

  var headers = data[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var userIndex = headers.indexOf("user_id");
  var results = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var rowUser = userIndex !== -1 ? String(row[userIndex]) : "system";
    if (rowUser === "system" || rowUser === String(userId)) {
      var obj = {};
      for (var h = 0; h < headers.length; h++) {
        obj[headers[h]] = row[h];
      }
      results.push(obj);
    }
  }

  return results.length > 0 ? results : DEFAULT_CATEGORIES;
}

/**
 * Add an expense
 */
function addExpense(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.EXPENSES);
  if (!sheet) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.EXPENSES);
  }

  var id = data.id || ("tx_" + Utilities.getUuid().replace(/-/g, "").substring(0, 8));
  var userId = data.user_id || data.userId || "default_user";

  // Check if expense with this ID already exists -> update it
  var existingRows = sheet.getDataRange().getValues();
  if (existingRows.length > 1) {
    var existingHeaders = existingRows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
    var idCol = existingHeaders.indexOf("id");
    if (idCol !== -1) {
      for (var i = 1; i < existingRows.length; i++) {
        if (String(existingRows[i][idCol]) === String(id)) {
          return updateExpense(data);
        }
      }
    }
  }

  var date = data.date || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "GMT", "yyyy-MM-dd");
  var title = data.title || data.note || data.description || "Expense";
  var amount = Number(data.amount) || 0;
  var currency = data.currency || "USD";
  var category = data.category || "other";
  var note = data.note || data.description || "";
  var paymentMethod = data.payment_method || data.paymentMethod || data["payment method"] || "Card";
  var type = data.type || "expense";
  var receiptUrl = data.receipt_url || data.receiptUrl || data.receipt || "";
  var createdAt = data.created_at || data.createdAt || new Date().toISOString();

  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.EXPENSES);
    lastCol = sheet.getLastColumn();
  }

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return String(h).trim().toLowerCase().replace(/\s+/g, '_');
  });

  var row = headers.map(function(h) {
    switch (h) {
      case "id": return id;
      case "user_id": return userId;
      case "date": return date;
      case "title": return title;
      case "amount": return amount;
      case "currency": return currency;
      case "category": return category;
      case "note": return note;
      case "payment_method": return paymentMethod;
      case "type": return type;
      case "receipt_url": return receiptUrl;
      case "created_at": return createdAt;
      default: return data[h] !== undefined ? data[h] : "";
    }
  });

  sheet.appendRow(row);

  return {
    success: true,
    data: {
      id: id,
      user_id: userId,
      date: date,
      title: title,
      amount: amount,
      currency: currency,
      category: category,
      note: note,
      payment_method: paymentMethod,
      type: type,
      receipt_url: receiptUrl,
      created_at: createdAt
    }
  };
}

/**
 * Update an existing expense
 */
function updateExpense(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.EXPENSES);
  if (!sheet) return { success: false, error: "Expenses sheet not found" };

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(data.id)) {
      var rowNum = i + 1;
      var setCol = function(key, val) {
        var idx = headers.indexOf(key);
        if (idx !== -1 && val !== undefined) {
          sheet.getRange(rowNum, idx + 1).setValue(val);
        }
      };

      var titleVal = data.title !== undefined ? data.title : (data.note || data.description);

      setCol("date", data.date);
      setCol("title", titleVal);
      if (data.amount !== undefined) setCol("amount", Number(data.amount));
      setCol("currency", data.currency);
      setCol("category", data.category);
      setCol("note", data.note !== undefined ? data.note : data.description);
      setCol("payment_method", data.payment_method || data.paymentMethod);
      setCol("type", data.type);
      setCol("receipt_url", data.receipt_url || data.receiptUrl || data.receipt);

      return { success: true, message: "Expense updated" };
    }
  }

  // If not found, add it
  return addExpense(data);
}

/**
 * Delete a row by ID in given sheet
 */
function deleteRowById(sheetName, id, userId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return { success: false, error: "Sheet not found: " + sheetName };

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");
  var userIndex = headers.indexOf("user_id") !== -1 ? headers.indexOf("user_id") : headers.indexOf("payer_id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(id)) {
      if (userIndex !== -1 && userId && String(rows[i][userIndex]) !== String(userId) && userId !== "all" && String(rows[i][userIndex]) !== "default_user" && String(rows[i][userIndex]) !== "system") {
        return { success: false, error: "Unauthorized to delete this record" };
      }
      sheet.deleteRow(i + 1);
      return { success: true, message: "Record deleted" };
    }
  }

  return { success: false, error: "Record not found with ID: " + id };
}

/**
 * Batch sync offline items
 */
function batchSyncExpenses(items, userId) {
  var results = { added: 0, updated: 0, errors: [] };
  items.forEach(function(item) {
    item.user_id = item.user_id || item.userId || userId;
    try {
      if (item._deleted || item.deleted) {
        deleteRowById(SHEETS.EXPENSES, item.id, userId);
      } else {
        var res = updateExpense(item);
        if (res && res.message === "Expense updated") {
          results.updated++;
        } else {
          results.added++;
        }
      }
    } catch(err) {
      results.errors.push({ id: item.id, error: err.toString() });
    }
  });
  return { success: true, results: results };
}

/**
 * Save or update budget (supports single budget or batch array)
 */
function saveBudget(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.BUDGETS);
  if (!sheet) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.BUDGETS);
  }

  // Handle batch saving if items array passed
  if (Array.isArray(data.items)) {
    var count = 0;
    data.items.forEach(function(b) {
      b.user_id = b.user_id || b.userId || data.user_id;
      saveSingleBudget(sheet, b);
      count++;
    });
    return { success: true, message: "Saved " + count + " budgets" };
  }

  return saveSingleBudget(sheet, data);
}

function saveSingleBudget(sheet, data) {
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var catIndex = headers.indexOf("category");
  var monthIndex = headers.indexOf("month");
  var userIndex = headers.indexOf("user_id");

  var userId = data.user_id || data.userId || "default_user";
  var month = String(data.month || "").trim();
  if (month.length > 7 && month.indexOf("-") === 4) {
    month = month.substring(0, 7);
  }
  var category = String(data.category);
  var limitAmount = Number(data.limit_amount !== undefined ? data.limit_amount : data.limit) || 0;
  var currency = data.currency || "USD";
  var id = data.id || ("tx_" + Utilities.getUuid().replace(/-/g, "").substring(0, 8));

  for (var i = 1; i < rows.length; i++) {
    var rowMonth = rows[i][monthIndex];
    if (rowMonth instanceof Date) {
      rowMonth = Utilities.formatDate(rowMonth, Session.getScriptTimeZone() || "GMT", "yyyy-MM");
    } else {
      rowMonth = String(rowMonth).trim();
      if (rowMonth.length > 7 && rowMonth.indexOf("-") === 4) {
        rowMonth = rowMonth.substring(0, 7);
      }
    }

    if (String(rows[i][userIndex]) === String(userId) && String(rows[i][catIndex]) === category && rowMonth === month) {
      var rowNum = i + 1;
      sheet.getRange(rowNum, headers.indexOf("limit_amount") + 1).setValue(limitAmount);
      sheet.getRange(rowNum, headers.indexOf("currency") + 1).setValue(currency);
      return { success: true, message: "Budget updated", id: rows[i][headers.indexOf("id")] };
    }
  }

  sheet.appendRow([id, userId, category, month, limitAmount, currency]);
  return { success: true, message: "Budget created", id: id };
}

/**
 * Save or update recurring subscription
 */
function saveRecurring(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.RECURRING);
  if (!sheet) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.RECURRING);
  }

  var id = data.id || ("tx_" + Utilities.getUuid().replace(/-/g, "").substring(0, 8));
  var userId = data.user_id || data.userId || "default_user";
  var name = data.name || "Subscription";
  var amount = Number(data.amount) || 0;
  var currency = data.currency || "USD";
  var frequency = data.frequency || "monthly";
  var nextDue = data.next_due || data.nextDue || "";
  var category = data.category || "bills";
  var status = data.status || "active";

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(id)) {
      var rowNum = i + 1;
      sheet.getRange(rowNum, headers.indexOf("name") + 1).setValue(name);
      sheet.getRange(rowNum, headers.indexOf("amount") + 1).setValue(amount);
      sheet.getRange(rowNum, headers.indexOf("currency") + 1).setValue(currency);
      sheet.getRange(rowNum, headers.indexOf("frequency") + 1).setValue(frequency);
      sheet.getRange(rowNum, headers.indexOf("next_due") + 1).setValue(nextDue);
      sheet.getRange(rowNum, headers.indexOf("category") + 1).setValue(category);
      sheet.getRange(rowNum, headers.indexOf("status") + 1).setValue(status);
      return { success: true, message: "Recurring item updated", id: id };
    }
  }

  sheet.appendRow([id, userId, name, amount, currency, frequency, nextDue, category, status]);
  return { success: true, message: "Recurring item created", id: id };
}

/**
 * Save or update a split bill
 */
function saveSplit(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.SPLITS);
  if (!sheet) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.SPLITS);
  }

  var id = data.id || ("tx_" + Utilities.getUuid().replace(/-/g, "").substring(0, 8));
  var expenseId = data.expense_id || data.expenseId || "";
  var payerId = data.payer_id || data.payerId || data.user_id || data.userId || "default_user";
  var participantName = data.participant_name || data.participantName || data.person || "";
  var amountOwed = Number(data.amount_owed !== undefined ? data.amount_owed : data.amount) || 0;
  var settled = (data.settled === true || String(data.settled).toLowerCase() === "true");
  var note = data.note || "";

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(id)) {
      var rowNum = i + 1;
      sheet.getRange(rowNum, headers.indexOf("participant_name") + 1).setValue(participantName);
      sheet.getRange(rowNum, headers.indexOf("amount_owed") + 1).setValue(amountOwed);
      sheet.getRange(rowNum, headers.indexOf("settled") + 1).setValue(settled);
      sheet.getRange(rowNum, headers.indexOf("note") + 1).setValue(note);
      if (expenseId) sheet.getRange(rowNum, headers.indexOf("expense_id") + 1).setValue(expenseId);
      return { success: true, message: "Split updated", id: id };
    }
  }

  sheet.appendRow([id, expenseId, payerId, participantName, amountOwed, settled, note]);
  return { success: true, message: "Split created", id: id };
}

/**
 * Settle or unsettle a split
 */
function settleSplit(id, settled, userId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.SPLITS);
  if (!sheet) return { success: false, error: "Splits sheet not found" };

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(id)) {
      sheet.getRange(i + 1, headers.indexOf("settled") + 1).setValue(settled);
      return { success: true, message: "Split marked as " + (settled ? "settled" : "unsettled") };
    }
  }

  return { success: false, error: "Split not found" };
}

/**
 * Save or update savings goal
 */
function saveGoal(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.GOALS);
  if (!sheet) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.GOALS);
  }

  var id = data.id || ("tx_" + Utilities.getUuid().replace(/-/g, "").substring(0, 8));
  var userId = data.user_id || data.userId || "default_user";
  var name = data.name || "Goal";
  var emoji = data.emoji || "🎯";
  var target = Number(data.target) || 0;
  var saved = Number(data.saved) || 0;
  var deadline = data.deadline ? String(data.deadline) : "";
  var createdAt = data.created_at || data.createdAt || new Date().toISOString();

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(id)) {
      var rowNum = i + 1;
      sheet.getRange(rowNum, headers.indexOf("name") + 1).setValue(name);
      sheet.getRange(rowNum, headers.indexOf("emoji") + 1).setValue(emoji);
      sheet.getRange(rowNum, headers.indexOf("target") + 1).setValue(target);
      sheet.getRange(rowNum, headers.indexOf("saved") + 1).setValue(saved);
      sheet.getRange(rowNum, headers.indexOf("deadline") + 1).setValue(deadline);
      return { success: true, message: "Goal updated", id: id };
    }
  }

  sheet.appendRow([id, userId, name, emoji, target, saved, deadline, createdAt]);
  return { success: true, message: "Goal created", id: id };
}

/**
 * Batch sync savings goals
 */
function batchSyncGoals(items, userId) {
  var results = { added: 0, updated: 0, errors: [] };
  items.forEach(function(item) {
    item.user_id = item.user_id || item.userId || userId;
    try {
      if (item._deleted || item.deleted) {
        deleteRowById(SHEETS.GOALS, item.id, userId);
      } else {
        var res = saveGoal(item);
        if (res && res.message === "Goal updated") {
          results.updated++;
        } else {
          results.added++;
        }
      }
    } catch(err) {
      results.errors.push({ id: item.id, error: err.toString() });
    }
  });
  return { success: true, results: results };
}

/**
 * Save custom category
 */
function saveCategory(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.CATEGORIES);
  if (!sheet) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.CATEGORIES);
  }

  var id = data.id || "cat_" + Utilities.getUuid().substring(0, 8);
  var userId = data.user_id || data.userId || "default_user";
  var name = data.name || "Custom Category";
  var icon = data.icon || "Tag";
  var color = data.color || "#64748B";

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(id)) {
      var rowNum = i + 1;
      sheet.getRange(rowNum, headers.indexOf("name") + 1).setValue(name);
      sheet.getRange(rowNum, headers.indexOf("icon") + 1).setValue(icon);
      sheet.getRange(rowNum, headers.indexOf("color") + 1).setValue(color);
      return { success: true, message: "Category updated", id: id, name: name, icon: icon, color: color };
    }
  }

  sheet.appendRow([id, userId, name, icon, color]);
  return { success: true, message: "Category created", id: id, name: name, icon: icon, color: color };
}

/**
 * Upsert user profile
 */
function upsertUser(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEETS.USERS);
  if (!sheet) {
    initDatabase();
    sheet = ss.getSheetByName(SHEETS.USERS);
  }

  var id = data.id || data.user_id || data.userId || data.email || "default_user";
  var email = data.email || "";
  var name = data.name || "Expense User";
  var avatarUrl = data.avatar_url || data.avatarUrl || "";
  var defaultCurrency = data.default_currency || data.defaultCurrency || data.currency || "USD";
  var pinHash = data.pin_hash || data.pinHash || data.pin || "";
  var biometricsEnabled = (data.biometrics_enabled === true || data.biometric === true);
  var monthlyBudget = Number(data.monthly_budget !== undefined ? data.monthly_budget : data.monthlyBudget) || 0;
  var now = new Date().toISOString();

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function(h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
  var idIndex = headers.indexOf("id");

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idIndex]) === String(id)) {
      var rowNum = i + 1;
      if (email && headers.indexOf("email") !== -1) sheet.getRange(rowNum, headers.indexOf("email") + 1).setValue(email);
      if (name && headers.indexOf("name") !== -1) sheet.getRange(rowNum, headers.indexOf("name") + 1).setValue(name);
      if (avatarUrl && headers.indexOf("avatar_url") !== -1) sheet.getRange(rowNum, headers.indexOf("avatar_url") + 1).setValue(avatarUrl);
      if (defaultCurrency && headers.indexOf("default_currency") !== -1) sheet.getRange(rowNum, headers.indexOf("default_currency") + 1).setValue(defaultCurrency);
      if (pinHash && headers.indexOf("pin_hash") !== -1) sheet.getRange(rowNum, headers.indexOf("pin_hash") + 1).setValue(pinHash);
      if (headers.indexOf("biometrics_enabled") !== -1) sheet.getRange(rowNum, headers.indexOf("biometrics_enabled") + 1).setValue(biometricsEnabled);
      if (headers.indexOf("monthly_budget") !== -1) sheet.getRange(rowNum, headers.indexOf("monthly_budget") + 1).setValue(monthlyBudget);
      if (headers.indexOf("updated_at") !== -1) sheet.getRange(rowNum, headers.indexOf("updated_at") + 1).setValue(now);

      return { success: true, message: "User updated", user_id: id };
    }
  }

  sheet.appendRow([id, email, name, avatarUrl, defaultCurrency, pinHash, biometricsEnabled, monthlyBudget, now, now]);
  return { success: true, message: "User created", user_id: id };
}

/**
 * 🛠️ ONE-CLICK MIGRATION TOOL:
 * If you have old expense tracker data in your sheet, simply name that tab "OldExpenses"
 * (with your original columns: date, amount, category, description, id, payment method, type),
 * then select "migrateOldExpenses" in the toolbar dropdown and click "Run".
 * It will cleanly convert and migrate all your historical records into the new "expenses" sheet!
 */
function migrateOldExpenses() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var oldSheet = ss.getSheetByName("OldExpenses") || ss.getSheetByName("old_expenses") || ss.getSheetByName("Sheet1");
  if (!oldSheet) {
    Logger.log("No old sheet found named 'OldExpenses'. Please name your old data tab 'OldExpenses' and run again.");
    return { success: false, message: "No sheet named 'OldExpenses' found." };
  }

  initDatabase();
  var newSheet = ss.getSheetByName(SHEETS.EXPENSES);
  var oldData = oldSheet.getDataRange().getValues();
  if (oldData.length <= 1) {
    return { success: false, message: "No data rows in old sheet." };
  }

  var oldHeaders = oldData[0].map(function(h) { return String(h).trim().toLowerCase(); });
  var dateIdx = oldHeaders.indexOf("date");
  var titleIdx = oldHeaders.indexOf("title");
  var amountIdx = oldHeaders.indexOf("amount");
  var catIdx = oldHeaders.indexOf("category");
  var descIdx = oldHeaders.indexOf("description") !== -1 ? oldHeaders.indexOf("description") : oldHeaders.indexOf("note");
  var idIdx = oldHeaders.indexOf("id");
  var curIdx = oldHeaders.indexOf("currency");
  var payIdx = oldHeaders.indexOf("payment method") !== -1 ? oldHeaders.indexOf("payment method") : oldHeaders.indexOf("payment_method");
  var typeIdx = oldHeaders.indexOf("type");

  var migratedCount = 0;
  var rowsToAppend = [];

  for (var i = 1; i < oldData.length; i++) {
    var r = oldData[i];
    var id = (idIdx !== -1 && r[idIdx]) ? String(r[idIdx]) : ("tx_" + Utilities.getUuid().replace(/-/g, "").substring(0, 8));
    var userId = "default_user";
    var dateVal = (dateIdx !== -1 && r[dateIdx]) ? r[dateIdx] : new Date();
    var date = (dateVal instanceof Date)
      ? Utilities.formatDate(dateVal, Session.getScriptTimeZone() || "GMT", "yyyy-MM-dd")
      : String(dateVal);
    var note = (descIdx !== -1 && r[descIdx]) ? String(r[descIdx]) : "";
    var title = (titleIdx !== -1 && r[titleIdx]) ? String(r[titleIdx]) : (note || "Expense");
    var amount = (amountIdx !== -1) ? Number(r[amountIdx]) || 0 : 0;
    var currency = (curIdx !== -1 && r[curIdx]) ? String(r[curIdx]).trim().toUpperCase() : "USD";
    var category = (catIdx !== -1 && r[catIdx]) ? String(r[catIdx]) : "other";
    var paymentMethod = (payIdx !== -1 && r[payIdx]) ? String(r[payIdx]) : "Card";
    var type = (typeIdx !== -1 && r[typeIdx]) ? String(r[typeIdx]) : "expense";
    var receiptUrl = "";
    var createdAt = date || new Date().toISOString();

    rowsToAppend.push([id, userId, date, title, amount, currency, category, note, paymentMethod, type, receiptUrl, createdAt]);
    migratedCount++;
  }

  if (rowsToAppend.length > 0) {
    var startRow = newSheet.getLastRow() + 1;
    newSheet.getRange(startRow, 1, rowsToAppend.length, rowsToAppend[0].length).setValues(rowsToAppend);
  }

  Logger.log("Successfully migrated " + migratedCount + " rows into 'expenses' sheet!");
  return { success: true, count: migratedCount };
}
