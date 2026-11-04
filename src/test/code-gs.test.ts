import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Mock Google Apps Script environment
class MockSheet {
  name: string;
  rows: any[][] = [];
  frozenRows = 0;

  constructor(name: string) {
    this.name = name;
  }

  getLastRow() {
    return this.rows.length;
  }

  getLastColumn() {
    if (this.rows.length === 0) return 0;
    return Math.max(...this.rows.map(r => r.length));
  }

  appendRow(row: any[]) {
    this.rows.push([...row]);
  }

  getDataRange() {
    const rows = this.rows;
    return {
      getValues: () => rows.map(r => [...r]),
    };
  }

  getRange(row: number, col: number, numRows = 1, numCols = 1) {
    const self = this;
    return {
      setBackground: () => {},
      setFontColor: () => {},
      setFontWeight: () => {},
      setHorizontalAlignment: () => {},
      setValue: (val: any) => {
        const rIdx = row - 1;
        const cIdx = col - 1;
        while (self.rows.length <= rIdx) {
          self.rows.push([]);
        }
        const target = self.rows[rIdx];
        if (!target) throw new Error('Missing target row');
        while (target.length <= cIdx) target.push('');
        target[cIdx] = val;
      },
      getValues: () => {
        const result: any[][] = [];
        for (let r = 0; r < numRows; r++) {
          const rowVals: any[] = [];
          for (let c = 0; c < numCols; c++) {
            const rIdx = row - 1 + r;
            const cIdx = col - 1 + c;
            rowVals.push(self.rows[rIdx]?.[cIdx] ?? '');
          }
          result.push(rowVals);
        }
        return result;
      },
      setValues: (matrix: any[][]) => {
        for (let r = 0; r < matrix.length; r++) {
          const rIdx = row - 1 + r;
          while (self.rows.length <= rIdx) {
            self.rows.push([]);
          }
          const source = matrix[r];
          const target = self.rows[rIdx];
          if (!source || !target) throw new Error('Missing matrix row');
          for (let c = 0; c < source.length; c++) {
            const cIdx = col - 1 + c;
            while (target.length <= cIdx) target.push('');
            target[cIdx] = source[c];
          }
        }
      },
    };
  }

  setFrozenRows(num: number) {
    this.frozenRows = num;
  }

  deleteRow(rowNum: number) {
    if (rowNum >= 1 && rowNum <= this.rows.length) {
      this.rows.splice(rowNum - 1, 1);
    }
  }
}

class MockSpreadsheet {
  sheets: Map<string, MockSheet> = new Map();

  constructor() {
    this.sheets.set('Sheet1', new MockSheet('Sheet1'));
  }

  getSheetByName(name: string) {
    return this.sheets.get(name) || null;
  }

  insertSheet(name: string) {
    const s = new MockSheet(name);
    this.sheets.set(name, s);
    return s;
  }

  deleteSheet(sheet: MockSheet) {
    this.sheets.delete(sheet.name);
  }

  getSheets() {
    return Array.from(this.sheets.values());
  }
}

function createGasSandbox() {
  const ss = new MockSpreadsheet();
  const context: any = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {},
      }),
    },
    Session: {
      getScriptTimeZone: () => 'GMT',
    },
    Utilities: {
      formatDate: (d: Date, tz: string, fmt: string) => {
        if (!(d instanceof Date)) return String(d);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, '0');
        const day = String(d.getUTCDate()).padStart(2, '0');
        if (fmt === 'yyyy-MM') return `${y}-${m}`;
        if (fmt === 'yyyy-MM-dd') return `${y}-${m}-${day}`;
        return d.toISOString();
      },
      getUuid: () => Math.random().toString(36).substring(2, 10),
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (text: string) => ({
        setMimeType: () => text,
      }),
    },
    Logger: {
      log: () => {},
    },
  };

  const code = fs.readFileSync(path.resolve(__dirname, '../../Code.gs'), 'utf8');
  const fn = new Function(...Object.keys(context), `${code}\n return { doGet, doPost, initDatabase, addExpense, updateExpense, deleteRowById, batchSyncExpenses, saveBudget, saveRecurring, saveSplit, settleSplit, saveGoal, batchSyncGoals, saveCategory, upsertUser, migrateOldExpenses, getRows, getUser, getAllCategories, SHEETS, DEFAULT_CATEGORIES };`);
  const exports = fn(...Object.values(context));

  return { ss, ...exports };
}

describe('Code.gs Backend Tests', () => {
  let gas: ReturnType<typeof createGasSandbox>;

  beforeEach(() => {
    gas = createGasSandbox();
  });

  it('initializes the database with all 7 sheets and default categories', () => {
    const res = gas.initDatabase();
    expect(res.success).toBe(true);

    expect(gas.ss.getSheetByName('expenses')).not.toBeNull();
    expect(gas.ss.getSheetByName('budgets')).not.toBeNull();
    expect(gas.ss.getSheetByName('recurring')).not.toBeNull();
    expect(gas.ss.getSheetByName('splits')).not.toBeNull();
    expect(gas.ss.getSheetByName('categories')).not.toBeNull();
    expect(gas.ss.getSheetByName('users')).not.toBeNull();
    expect(gas.ss.getSheetByName('goals')).not.toBeNull();

    const catSheet = gas.ss.getSheetByName('categories');
    if (!catSheet) throw new Error('Categories sheet missing');
    expect(catSheet.getLastRow()).toBeGreaterThan(1);
  });

  it('handles doGet ping and init_database', () => {
    const pingRes = JSON.parse(gas.doGet({ parameter: { action: 'ping' } }));
    expect(pingRes.success).toBe(true);
    expect(pingRes.message).toContain('Backend API is live');

    const initRes = JSON.parse(gas.doGet({ parameter: { action: 'init_database' } }));
    expect(initRes.success).toBe(true);
  });

  it('supports add, update, delete expense via doPost', () => {
    gas.initDatabase();

    // Add expense
    const addRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'add_expense',
          id: 'exp_1',
          user_id: 'u1',
          title: 'Coffee',
          amount: 5.5,
          category: 'food',
          date: '2025-05-10',
        }),
      },
    }));
    expect(addRes.success).toBe(true);
    expect(addRes.data.id).toBe('exp_1');

    // Get expenses
    const getRes = JSON.parse(gas.doGet({ parameter: { action: 'get_expenses', user_id: 'u1' } }));
    expect(getRes.success).toBe(true);
    expect(getRes.data.length).toBe(1);
    expect(getRes.data[0].title).toBe('Coffee');
    expect(getRes.data[0].synced).toBe(true);

    // Update expense
    const updateRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'update_expense',
          id: 'exp_1',
          user_id: 'u1',
          title: 'Latte',
          amount: 6.0,
        }),
      },
    }));
    expect(updateRes.success).toBe(true);

    const getRes2 = JSON.parse(gas.doGet({ parameter: { action: 'get_expenses', user_id: 'u1' } }));
    expect(getRes2.data[0].title).toBe('Latte');
    expect(getRes2.data[0].amount).toBe(6.0);

    // Add expense with duplicate ID updates existing expense instead of appending
    gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'add_expense',
          id: 'exp_1',
          user_id: 'u1',
          title: 'Espresso',
          amount: 4.0,
        }),
      },
    });
    const getRes3 = JSON.parse(gas.doGet({ parameter: { action: 'get_expenses', user_id: 'u1' } }));
    expect(getRes3.data.length).toBe(1);
    expect(getRes3.data[0].title).toBe('Espresso');

    // Delete expense
    const delRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'delete_expense',
          id: 'exp_1',
          user_id: 'u1',
        }),
      },
    }));
    expect(delRes.success).toBe(true);

    const getRes4 = JSON.parse(gas.doGet({ parameter: { action: 'get_expenses', user_id: 'u1' } }));
    expect(getRes4.data.length).toBe(0);
  });

  it('supports budget month formatting and upsert', () => {
    gas.initDatabase();

    const saveRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'save_budget',
          user_id: 'u1',
          category: 'food',
          month: '2025-05-01', // Should normalize to 2025-05
          limit_amount: 300,
        }),
      },
    }));
    expect(saveRes.success).toBe(true);

    const getBudgets = JSON.parse(gas.doGet({ parameter: { action: 'get_budgets', user_id: 'u1' } }));
    expect(getBudgets.data.length).toBe(1);
    expect(getBudgets.data[0].month).toBe('2025-05');

    // Update existing budget
    gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'save_budget',
          user_id: 'u1',
          category: 'food',
          month: '2025-05',
          limit_amount: 400,
        }),
      },
    });

    const getBudgets2 = JSON.parse(gas.doGet({ parameter: { action: 'get_budgets', user_id: 'u1' } }));
    expect(getBudgets2.data.length).toBe(1);
    expect(getBudgets2.data[0].limit_amount).toBe(400);
  });

  it('supports batch sync expenses', () => {
    gas.initDatabase();

    const batchRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'batch_sync_expenses',
          user_id: 'u1',
          items: [
            { id: 'b1', title: 'Groceries', amount: 50, date: '2025-05-01' },
            { id: 'b2', title: 'Uber', amount: 20, date: '2025-05-02' },
          ],
        }),
      },
    }));

    expect(batchRes.success).toBe(true);
    expect(batchRes.results.added).toBe(2);

    const getRes = JSON.parse(gas.doGet({ parameter: { action: 'get_all_data', user_id: 'u1' } }));
    expect(getRes.expenses.length).toBe(2);
  });

  it('migrates legacy sheet data smoothly', () => {
    const oldSheet = gas.ss.insertSheet('OldExpenses');
    oldSheet.appendRow(['Date', 'Title', 'Amount', 'Category', 'Description', 'ID', 'Payment Method']);
    oldSheet.appendRow(['2024-01-15', 'Dinner', 45, 'food', 'Pizza night', 'legacy_1', 'Cash']);

    const migRes = gas.migrateOldExpenses();
    expect(migRes.success).toBe(true);
    expect(migRes.count).toBe(1);

    const getRes = JSON.parse(gas.doGet({ parameter: { action: 'get_expenses' } }));
    expect(getRes.data.length).toBe(1);
    expect(getRes.data[0].title).toBe('Dinner');
    expect(getRes.data[0].amount).toBe(45);
  });

  it('supports save, update, delete savings goal and batch sync', () => {
    gas.initDatabase();

    // 1. Create a goal
    const saveRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'save_goal',
          id: 'goal_1',
          user_id: 'u1',
          name: 'Emergency Fund',
          emoji: '🛡️',
          target: 5000,
          saved: 1000,
          deadline: '2026-12-31',
        }),
      },
    }));
    expect(saveRes.success).toBe(true);
    expect(saveRes.id).toBe('goal_1');

    // 2. Fetch goals via get_goals
    const getRes = JSON.parse(gas.doGet({ parameter: { action: 'get_goals', user_id: 'u1' } }));
    expect(getRes.success).toBe(true);
    expect(getRes.data.length).toBe(1);
    expect(getRes.data[0].name).toBe('Emergency Fund');
    expect(getRes.data[0].emoji).toBe('🛡️');
    expect(getRes.data[0].target).toBe(5000);
    expect(getRes.data[0].saved).toBe(1000);
    expect(getRes.data[0].deadline).toBe('2026-12-31');

    // 3. Update goal (e.g. deposit 500 more)
    const updateRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'save_goal',
          id: 'goal_1',
          user_id: 'u1',
          name: 'Emergency Fund',
          emoji: '🛡️',
          target: 5000,
          saved: 1500,
          deadline: '2026-12-31',
        }),
      },
    }));
    expect(updateRes.success).toBe(true);
    expect(updateRes.message).toBe('Goal updated');

    // 4. Verify in get_all_data
    const allDataRes = JSON.parse(gas.doGet({ parameter: { action: 'get_all_data', user_id: 'u1' } }));
    expect(allDataRes.goals.length).toBe(1);
    expect(allDataRes.goals[0].saved).toBe(1500);

    // 5. Batch sync new goals
    const batchRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'batch_sync_goals',
          user_id: 'u1',
          items: [
            { id: 'goal_2', name: 'Japan Trip', emoji: '✈️', target: 3000, saved: 500 },
          ],
        }),
      },
    }));
    expect(batchRes.success).toBe(true);
    expect(batchRes.results.added).toBe(1);

    const getRes2 = JSON.parse(gas.doGet({ parameter: { action: 'get_goals', user_id: 'u1' } }));
    expect(getRes2.data.length).toBe(2);

    // 6. Delete goal
    const delRes = JSON.parse(gas.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'delete_goal',
          id: 'goal_1',
          user_id: 'u1',
        }),
      },
    }));
    expect(delRes.success).toBe(true);

    const getRes3 = JSON.parse(gas.doGet({ parameter: { action: 'get_goals', user_id: 'u1' } }));
    expect(getRes3.data.length).toBe(1);
    expect(getRes3.data[0].id).toBe('goal_2');
  });
});
