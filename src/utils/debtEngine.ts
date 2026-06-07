export interface Profile {
  id: string;
  name: string;
  email: string;
  public_user_id: string;
  avatar_url?: string | null;
}

export interface Expense {
  id: string;
  group_id: string;
  amount: number;
  description: string;
  paid_by: string;
  split_type: 'equal' | 'percentage' | 'exact';
  created_at: string;
}

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  user_id: string;
  amount: number;
  percentage?: number | null;
}

export interface Settlement {
  id: string;
  group_id: string;
  payer_id: string;
  receiver_id: string; // updated from payee_id
  amount: number;
  status: 'pending' | 'completed' | 'pending_approval' | 'rejected'; // V2 additions
  method: 'cash' | 'upi' | 'bank_transfer';
  created_at: string;
  settled_at?: string | null; // V2 additions
}

export interface SimplifiedDebt {
  from: string;
  to: string;
  amount: number;
}

export interface GroupMetrics {
  totalExpenses: number;
  totalSettled: number;
  outstandingBalance: number;
  settlementProgress: number;
}

/**
 * Helper to round a number to 2 decimal places to avoid JS float precision issues
 */
export function roundToTwoDecimals(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Computes net balances for all members of a group.
 * Positive value = User is owed money.
 * Negative value = User owes money.
 */
export function calculateNetBalances(
  memberIds: string[],
  expenses: Expense[],
  splits: ExpenseSplit[],
  settlements: Settlement[]
): Record<string, number> {
  const balances: Record<string, number> = {};

  // Initialize balances to 0 for all group members
  memberIds.forEach((id) => {
    balances[id] = 0;
  });

  // Create a fast lookup for splits grouped by expense_id
  const splitsByExpense: Record<string, ExpenseSplit[]> = {};
  splits.forEach((split) => {
    if (!splitsByExpense[split.expense_id]) {
      splitsByExpense[split.expense_id] = [];
    }
    splitsByExpense[split.expense_id].push(split);
  });

  // Process expenses and their splits
  expenses.forEach((expense) => {
    // Add full paid amount to the payer
    if (balances[expense.paid_by] !== undefined) {
      balances[expense.paid_by] += expense.amount;
    }

    // Deduct split amount from each participant
    const expenseSplits = splitsByExpense[expense.id] || [];
    expenseSplits.forEach((split) => {
      if (balances[split.user_id] !== undefined) {
        balances[split.user_id] -= split.amount;
      }
    });
  });

  // Process settlements (Only count completed settlements in balance)
  settlements.forEach((settlement) => {
    if (settlement.status !== 'completed') return;

    // Payer's debt decreases, so their balance goes up
    if (balances[settlement.payer_id] !== undefined) {
      balances[settlement.payer_id] += settlement.amount;
    }
    // Receiver's credit decreases (they received cash), so their balance goes down
    if (balances[settlement.receiver_id] !== undefined) {
      balances[settlement.receiver_id] -= settlement.amount;
    }
  });

  // Round all balances to 2 decimal places to prevent floating-point anomalies
  Object.keys(balances).forEach((key) => {
    balances[key] = roundToTwoDecimals(balances[key]);
  });

  return balances;
}

/**
 * Greedily resolves debts to output the minimum set of transactions required to settle up.
 */
export function simplifyDebts(balances: Record<string, number>): SimplifiedDebt[] {
  const debtors: { id: string; amount: number }[] = [];
  const creditors: { id: string; amount: number }[] = [];

  // Categorize members as debtors or creditors based on net balance
  Object.entries(balances).forEach(([id, balance]) => {
    if (balance < -0.01) {
      debtors.push({ id, amount: Math.abs(balance) });
    } else if (balance > 0.01) {
      creditors.push({ id, amount: balance });
    }
  });

  const transactions: SimplifiedDebt[] = [];

  // Greedy matching loop
  while (debtors.length > 0 && creditors.length > 0) {
    // Always sort to process the largest debtor and creditor first
    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    const debtor = debtors[0];
    const creditor = creditors[0];

    const settleAmount = roundToTwoDecimals(Math.min(debtor.amount, creditor.amount));

    if (settleAmount > 0.01) {
      transactions.push({
        from: debtor.id,
        to: creditor.id,
        amount: settleAmount,
      });
    }

    debtor.amount = roundToTwoDecimals(debtor.amount - settleAmount);
    creditor.amount = roundToTwoDecimals(creditor.amount - settleAmount);

    if (debtor.amount <= 0.01) {
      debtors.shift();
    }
    if (creditor.amount <= 0.01) {
      creditors.shift();
    }
  }

  return transactions;
}

/**
 * Calculates detailed metrics for a group including Total Spend, Total Settled,
 * Outstanding Balance for the current user, and overall Settlement Progress percentage.
 */
export function calculateGroupMetrics(
  memberIds: string[],
  expenses: Expense[],
  splits: ExpenseSplit[],
  settlements: Settlement[],
  currentUserId: string
): GroupMetrics {
  // 1. Calculate net balances using completed settlements (Current Outstanding)
  const netBalances = calculateNetBalances(memberIds, expenses, splits, settlements);
  const userPos = netBalances[currentUserId] || 0;

  const currentSimplified = simplifyDebts(netBalances);
  const currentOutstandingTotal = currentSimplified.reduce((sum, d) => sum + d.amount, 0);

  // 2. Calculate net balances without any settlements (Original Outstanding)
  const originalBalances = calculateNetBalances(memberIds, expenses, splits, []);
  const originalSimplified = simplifyDebts(originalBalances);
  const originalOutstandingTotal = originalSimplified.reduce((sum, d) => sum + d.amount, 0);

  // 3. Compute Total Settled
  let totalSettled = originalOutstandingTotal - currentOutstandingTotal;
  if (totalSettled < 0) totalSettled = 0;
  totalSettled = roundToTwoDecimals(totalSettled);

  // 4. Calculate total spend (expenses)
  const totalExpenses = expenses.reduce((sum, exp) => sum + exp.amount, 0);

  // 5. Calculate settlement progress
  let settlementProgress = 100;
  if (originalOutstandingTotal > 0.01) {
    settlementProgress = roundToTwoDecimals((totalSettled / originalOutstandingTotal) * 100);
  }

  return {
    totalExpenses: roundToTwoDecimals(totalExpenses),
    totalSettled: roundToTwoDecimals(totalSettled),
    outstandingBalance: userPos,
    settlementProgress: Math.min(100, Math.max(0, settlementProgress)),
  };
}
