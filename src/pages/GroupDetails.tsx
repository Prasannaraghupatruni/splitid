import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import supabase from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Layout } from '../components/Layout';
import { ReceiptUploader } from '../components/ReceiptUploader';
import {
  calculateNetBalances,
  simplifyDebts,
  calculateGroupMetrics,
  Profile,
  Expense,
  ExpenseSplit,
  Settlement,
  SimplifiedDebt,
  roundToTwoDecimals
} from '../utils/debtEngine';

export const GroupDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [group, setGroup] = useState<any>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [splits, setSplits] = useState<ExpenseSplit[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [errorCard, setErrorCard] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'timeline' | 'balances'>('timeline');

  // Math calculated states
  const [netBalances, setNetBalances] = useState<Record<string, number>>({});
  const [simplifiedDebts, setSimplifiedDebts] = useState<SimplifiedDebt[]>([]);
  const [totalSpend, setTotalSpend] = useState(0);
  const [totalSettled, setTotalSettled] = useState(0);
  const [settlementProgress, setSettlementProgress] = useState(100);

  // Invite member modal
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);

  // Add Expense modal
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expensePaidBy, setExpensePaidBy] = useState('');
  const [expenseReceipt, setExpenseReceipt] = useState('');
  const [expenseSplitType, setExpenseSplitType] = useState<'equal' | 'percentage' | 'exact'>('equal');
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [splitInputs, setSplitInputs] = useState<Record<string, string>>({});
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [submittingExpense, setSubmittingExpense] = useState(false);

  // Settle up modal
  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [selectedDebt, setSelectedDebt] = useState<SimplifiedDebt | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState<'cash' | 'upi' | 'bank_transfer'>('cash');
  const [settleError, setSettleError] = useState<string | null>(null);
  const [submittingSettlement, setSubmittingSettlement] = useState(false);

  // Unified Timeline state
  const [timelineItems, setTimelineItems] = useState<any[]>([]);

  const fetchGroupData = async () => {
    if (!id || !profile) return;
    try {
      setLoading(true);
      setErrorCard(null);

      // 1. Verify membership
      const { data: membership, error: memberCheckError } = await supabase
        .from('group_members')
        .select('*')
        .eq('group_id', id)
        .eq('user_id', profile.id)
        .maybeSingle();

      if (memberCheckError) {
        throw new Error('Insufficient permissions');
      }

      if (!membership) {
        setErrorCard('You are not a member of this group');
        setLoading(false);
        return;
      }

      // 2. Fetch Group
      const { data: groupRow, error: groupError } = await supabase
        .from('groups')
        .select('*')
        .eq('id', id)
        .single();
      
      if (groupError) {
        throw new Error('Group not found');
      }
      setGroup(groupRow);

      // 3. Fetch Members
      const { data: memberRows, error: membersError } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', id);

      if (membersError) throw new Error('Error fetching group members');
      const memberIds = memberRows.map((m) => m.user_id);

      const { data: profileRows, error: profilesError } = await supabase
        .from('profiles')
        .select('*')
        .in('id', memberIds);

      if (profilesError) throw new Error('Error fetching member profiles');
      setMembers(profileRows as Profile[]);

      // 4. Fetch Expenses
      const { data: expenseRows, error: expensesError } = await supabase
        .from('expenses')
        .select('*')
        .eq('group_id', id)
        .order('created_at', { ascending: false });

      if (expensesError) throw new Error('Error fetching expenses');
      setExpenses(expenseRows as Expense[]);

      // 5. Fetch Splits
      const expIds = expenseRows.map((e) => e.id);
      if (expIds.length > 0) {
        const { data: splitRows, error: splitsError } = await supabase
          .from('expense_splits')
          .select('*')
          .in('expense_id', expIds);

        if (splitsError) throw new Error('Error fetching expense splits');
        setSplits(splitRows as ExpenseSplit[]);
      } else {
        setSplits([]);
      }

      // 6. Fetch Settlements
      const { data: settlementRows, error: settlementsError } = await supabase
        .from('settlements')
        .select('*')
        .eq('group_id', id)
        .order('created_at', { ascending: false });

      if (settlementsError) throw new Error('Error fetching settlements history');
      setSettlements(settlementRows as Settlement[]);

      setExpensePaidBy(profile.id);

    } catch (err: any) {
      console.error('Error fetching group data:', err);
      setErrorCard(err.message || 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGroupData();
  }, [id, profile]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('modal') === 'expense') {
      setIsExpenseOpen(true);
    } else if (params.get('modal') === 'invite') {
      setIsInviteOpen(true);
    }
  }, [window.location.search]);

  // Calculations engine synchronization
  useEffect(() => {
    if (members.length === 0) return;

    const memberIds = members.map((m) => m.id);
    const calculatedBalances = calculateNetBalances(
      memberIds,
      expenses,
      splits,
      settlements
    );
    setNetBalances(calculatedBalances);

    const simplified = simplifyDebts(calculatedBalances);
    setSimplifiedDebts(simplified);

    // V2 Metrics calculation
    if (profile) {
      const metrics = calculateGroupMetrics(
        memberIds,
        expenses,
        splits,
        settlements,
        profile.id
      );
      setTotalSpend(metrics.totalExpenses);
      setTotalSettled(metrics.totalSettled);
      setSettlementProgress(metrics.settlementProgress);
    }

    if (selectedParticipants.length === 0) {
      setSelectedParticipants(memberIds);
    }

    // Assemble chronological timeline array
    const timeline = [
      ...expenses.map((e) => ({ ...e, timelineType: 'expense' })),
      ...settlements.map((s) => ({ ...s, timelineType: 'settlement' })),
    ];
    timeline.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    setTimelineItems(timeline);

  }, [members, expenses, splits, settlements, profile]);

  // Invite user by Split ID
  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setInviteSuccess(null);
    if (!inviteSearch || !id) return;

    let cleanId = inviteSearch.trim().toUpperCase();
    if (!cleanId.startsWith('SP-')) {
      cleanId = `SP-${cleanId}`;
    }

    try {
      const { data: userProfile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('public_user_id', cleanId)
        .maybeSingle();

      if (profileError) {
        throw new Error('Insufficient permissions');
      }

      if (!userProfile) {
        setInviteError('User not found');
        return;
      }

      if (members.some((m) => m.id === userProfile.id)) {
        setInviteError('User is already a member of this squad');
        return;
      }

      const { error: insertError } = await supabase
        .from('group_members')
        .insert({
          group_id: id,
          user_id: userProfile.id,
        });

      if (insertError) {
        throw new Error('Insufficient permissions');
      }

      setInviteSuccess(`Successfully added ${userProfile.name} to the group`);
      setInviteSearch('');
      fetchGroupData();
    } catch (err: any) {
      console.error(err);
      setInviteError(err.message || 'Error executing invitation');
    }
  };

  const handleToggleParticipant = (userId: string) => {
    if (selectedParticipants.includes(userId)) {
      if (selectedParticipants.length === 1) return;
      setSelectedParticipants(selectedParticipants.filter((id) => id !== userId));
    } else {
      setSelectedParticipants([...selectedParticipants, userId]);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseError(null);

    const amount = parseFloat(expenseAmount);
    if (isNaN(amount) || amount <= 0) {
      setExpenseError('Please enter a valid amount');
      return;
    }

    if (!expenseDesc.trim()) {
      setExpenseError('Please enter a description');
      return;
    }

    if (!expensePaidBy) {
      setExpenseError('Please select who paid');
      return;
    }

    if (selectedParticipants.length === 0) {
      setExpenseError('Please select at least one participant');
      return;
    }

    const calculatedSplits: { user_id: string; amount: number; percentage?: number }[] = [];

    if (expenseSplitType === 'equal') {
      const splitAmt = roundToTwoDecimals(amount / selectedParticipants.length);
      let runningSum = 0;
      selectedParticipants.forEach((pId, idx) => {
        let personalAmt = splitAmt;
        if (idx === selectedParticipants.length - 1) {
          personalAmt = roundToTwoDecimals(amount - runningSum);
        }
        runningSum = roundToTwoDecimals(runningSum + personalAmt);
        calculatedSplits.push({ user_id: pId, amount: personalAmt });
      });
    } else if (expenseSplitType === 'percentage') {
      let percentSum = 0;
      selectedParticipants.forEach((pId) => {
        const pVal = parseFloat(splitInputs[pId] || '0');
        percentSum += pVal;
      });

      if (Math.abs(percentSum - 100) > 0.01) {
        setExpenseError(`Total percentages must sum to 100%. (Current: ${percentSum}%)`);
        return;
      }

      let runningSum = 0;
      selectedParticipants.forEach((pId, idx) => {
        const pct = parseFloat(splitInputs[pId] || '0');
        let personalAmt = roundToTwoDecimals((pct / 100) * amount);
        if (idx === selectedParticipants.length - 1) {
          personalAmt = roundToTwoDecimals(amount - runningSum);
        }
        runningSum = roundToTwoDecimals(runningSum + personalAmt);
        calculatedSplits.push({ user_id: pId, amount: personalAmt, percentage: pct });
      });
    } else if (expenseSplitType === 'exact') {
      let exactSum = 0;
      selectedParticipants.forEach((pId) => {
        const val = parseFloat(splitInputs[pId] || '0');
        exactSum += val;
      });

      if (Math.abs(exactSum - amount) > 0.01) {
        setExpenseError(`Sum of exact amounts (₹${exactSum.toFixed(2)}) must equal the total expense amount (₹${amount.toFixed(2)}).`);
        return;
      }

      selectedParticipants.forEach((pId) => {
        const val = parseFloat(splitInputs[pId] || '0');
        calculatedSplits.push({ user_id: pId, amount: roundToTwoDecimals(val) });
      });
    }

    try {
      setSubmittingExpense(true);

      const { data: newExpense, error: expInsertError } = await supabase
        .from('expenses')
        .insert({
          group_id: id,
          amount: amount,
          description: expenseDesc.trim(),
          paid_by: expensePaidBy,
          split_type: expenseSplitType,
          receipt_url: expenseReceipt || null,
        })
        .select()
        .single();

      if (expInsertError) {
        throw new Error('Insufficient permissions');
      }

      const splitRows = calculatedSplits.map((item) => ({
        expense_id: newExpense.id,
        user_id: item.user_id,
        amount: item.amount,
        percentage: item.percentage || null,
      }));

      const { error: splitsInsertError } = await supabase
        .from('expense_splits')
        .insert(splitRows);

      if (splitsInsertError) {
        throw new Error('Insufficient permissions');
      }

      setExpenseAmount('');
      setExpenseDesc('');
      setExpenseReceipt('');
      setSplitInputs({});
      setIsExpenseOpen(false);
      
      await fetchGroupData();
    } catch (err: any) {
      console.error('Error logging expense:', err);
      setExpenseError(err.message || 'Unable to create expense');
    } finally {
      setSubmittingExpense(false);
    }
  };

  // Settle Up Submission (V2 structure checking status & receiver_id)
  const handleRecordSettlement = async () => {
    if (!selectedDebt || !id || !profile) return;
    setSettleError(null);

    const amount = parseFloat(settleAmount);
    if (isNaN(amount) || amount <= 0) {
      setSettleError('Please enter a valid amount');
      return;
    }

    // Limit amount to not exceed owed
    if (amount > selectedDebt.amount) {
      setSettleError(`Maximum settlement amount cannot exceed debt (₹${selectedDebt.amount.toFixed(2)})`);
      return;
    }

    // Safety checks for RLS requirements: payer_id = auth.uid()
    if (profile.id !== selectedDebt.from) {
      setSettleError('Insufficient permissions');
      return;
    }

    // Check if there is already a pending settlement for this debt
    const existingPending = settlements.find(
      (s) => s.status === 'pending_approval' && s.payer_id === selectedDebt.from && s.receiver_id === selectedDebt.to
    );
    if (existingPending) {
      setSettleError('There is already a pending settlement awaiting approval for this debt.');
      return;
    }

    try {
      setSubmittingSettlement(true);

      const payload = {
        group_id: id,
        payer_id: selectedDebt.from,
        receiver_id: selectedDebt.to,
        amount: amount,
        status: 'pending_approval',
        method: settleMethod,
        settled_at: null,
      };

      console.log('Inserting settlement payload:', payload);
      const { error } = await supabase.from('settlements').insert(payload);

      if (error) {
        console.error('Supabase error inserting settlement:', error);
        throw new Error(`Supabase error: ${error.message} (Code: ${error.code}, Detail: ${error.details || 'None'}, Hint: ${error.hint || 'None'})`);
      }

      setIsSettleOpen(false);
      setSelectedDebt(null);
      setSettleAmount('');
      await fetchGroupData();
    } catch (err: any) {
      console.error(err);
      setSettleError(err.message || 'Unable to create settlement');
    } finally {
      setSubmittingSettlement(false);
    }
  };

  // Receiver action to approve a pending settlement (V2 approval workflow)
  const handleApproveSettlement = async (settlementId: string) => {
    try {
      const { error } = await supabase
        .from('settlements')
        .update({
          status: 'completed',
          settled_at: new Date().toISOString(),
        })
        .eq('id', settlementId);

      if (error) {
        console.error('Supabase error approving settlement:', error);
        throw new Error(`Supabase error: ${error.message} (Code: ${error.code}, Detail: ${error.details || 'None'}, Hint: ${error.hint || 'None'})`);
      }

      await fetchGroupData();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Unable to update settlement status');
    }
  };

  // Receiver action to reject a pending settlement
  const handleRejectSettlement = async (settlementId: string) => {
    try {
      const { error } = await supabase
        .from('settlements')
        .update({
          status: 'rejected',
        })
        .eq('id', settlementId);

      if (error) {
        console.error('Supabase error rejecting settlement:', error);
        throw new Error(`Supabase error: ${error.message} (Code: ${error.code}, Detail: ${error.details || 'None'}, Hint: ${error.hint || 'None'})`);
      }

      await fetchGroupData();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Unable to reject settlement');
    }
  };



  const getMemberProfile = (userId: string) => {
    return members.find((m) => m.id === userId);
  };

  const userPosition = profile ? netBalances[profile.id] || 0 : 0;

  if (loading) {
    return (
      <Layout>
        <div className="glass-panel p-8 text-center text-white/60">
          <i className="fa-solid fa-circle-notch fa-spin text-2xl mb-2 text-brand-accent"></i>
          <p>Syncing group transaction ledgers...</p>
        </div>
      </Layout>
    );
  }

  // Error Card Banner
  if (errorCard) {
    return (
      <Layout>
        <div className="glass-panel p-8 text-center space-y-4 max-w-md mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-brand-warning/10 border border-brand-warning/20 flex items-center justify-center mx-auto text-brand-warning text-xl">
            <i className="fa-solid fa-triangle-exclamation"></i>
          </div>
          <h3 className="text-lg font-bold">Access Denied</h3>
          <p className="text-sm text-white/60">{errorCard}</p>
          <button
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2.5 rounded-xl grad-accent font-semibold text-xs tracking-wider hover:opacity-95"
          >
            Back to Dashboard
          </button>
        </div>
      </Layout>
    );
  }

  const isFullySettled = simplifiedDebts.length === 0;

  return (
    <Layout>
      {/* Group Header Card */}
      <div className="glass-panel p-6 relative overflow-hidden flex flex-col justify-between md:flex-row md:items-center gap-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-brand-accent/20 flex items-center justify-center text-2xl shadow-xl border border-white/5">
            {group?.category === 'trip' ? '✈️' : group?.category === 'home' ? '🏡' : group?.category === 'food' ? '🍔' : '🎭'}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold">{group?.name}</h2>
              <button
                onClick={() => setIsInviteOpen(true)}
                className="w-6 h-6 rounded-md bg-white/10 flex items-center justify-center text-[10px] text-white/80 hover:bg-brand-accent transition"
                title="Invite Member"
              >
                <i className="fa-solid fa-user-plus"></i>
              </button>
            </div>
            <p className="text-xs text-white/40 mt-0.5">
              Invite Code: <span className="font-semibold text-brand-accent">{group?.invite_code}</span>
            </p>
          </div>
        </div>

        <div className="flex gap-4 border-t border-white/5 pt-4 md:pt-0 md:border-0">
          <div>
            <span className="text-[10px] uppercase font-bold text-white/40 block">Total Spend</span>
            <span className="text-xl font-bold">₹{totalSpend.toFixed(2)}</span>
          </div>
          <div className="border-l border-white/10 pl-4">
            <span className="text-[10px] uppercase font-bold text-white/40 block">Your Balance</span>
            <span
              className={`text-xl font-bold ${
                userPosition > 0 ? 'text-brand-success' : userPosition < 0 ? 'text-brand-warning' : 'text-white/40'
              }`}
            >
              {userPosition > 0 ? `+₹${userPosition.toFixed(2)}` : userPosition < 0 ? `-₹${Math.abs(userPosition).toFixed(2)}` : '₹0.00'}
            </span>
          </div>
        </div>
      </div>

      {/* V2 Settlement Progress Card */}
      <div className="glass-panel p-5 space-y-3">
        <div className="flex justify-between items-center text-xs">
          <span className="font-semibold text-white/60">Settlement Progress</span>
          <span className="font-bold text-brand-accent">{settlementProgress.toFixed(0)}% Settled</span>
        </div>
        <div className="w-full h-2 rounded-full bg-white/5 overflow-hidden">
          <div
            className="h-full grad-accent transition-all duration-500 rounded-full"
            style={{ width: `${settlementProgress}%` }}
          ></div>
        </div>
        <div className="flex justify-between text-[10px] text-white/30 font-medium">
          <span>Spent: ₹{totalSpend.toFixed(2)}</span>
          <span>Settled: ₹{totalSettled.toFixed(2)}</span>
        </div>
      </div>

      {/* Tabs Menu */}
      <div className="flex gap-2 p-1.5 rounded-xl bg-white/5 border border-white/5">
        {(['timeline', 'balances'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold capitalize transition ${
              activeTab === tab ? 'grad-accent text-white shadow-sm' : 'text-white/60 hover:text-white'
            }`}
          >
            {tab === 'timeline' ? 'Timeline History' : 'Settlement Center'}
          </button>
        ))}
      </div>

      {/* Timeline Tab (V2 Chronological Unified Timeline of Expenses + Settlements) */}
      {activeTab === 'timeline' && (
        <div className="space-y-3">
          <div className="flex justify-between items-center px-1">
            <h4 className="font-bold text-sm text-white/40 uppercase tracking-wider">Timeline History</h4>
            <button
              onClick={() => setIsExpenseOpen(true)}
              className="text-xs font-semibold text-brand-accent hover:underline flex items-center gap-1"
            >
              <i className="fa-solid fa-plus-circle"></i> Log Expense
            </button>
          </div>

          {timelineItems.length === 0 ? (
            <div className="glass-panel p-8 text-center text-white/40">
              No transactions recorded. Click "Log Expense" to split something.
            </div>
          ) : (
            timelineItems.map((item) => {
              if (item.timelineType === 'expense') {
                const payer = getMemberProfile(item.paid_by);
                const userSplit = splits.find((s) => s.expense_id === item.id && s.user_id === profile?.id);
                const isPayer = item.paid_by === profile?.id;
                
                let positionText = '';
                let positionClass = 'text-white/40';

                if (isPayer) {
                  const lent = item.amount - (userSplit?.amount || 0);
                  if (lent > 0) {
                    positionText = `You lent ₹${lent.toFixed(2)}`;
                    positionClass = 'text-brand-success';
                  } else {
                    positionText = 'You paid';
                  }
                } else if (userSplit) {
                  positionText = `You owe ₹${userSplit.amount.toFixed(2)}`;
                  positionClass = 'text-brand-warning';
                }

                return (
                  <div
                    key={`exp-${item.id}`}
                    onClick={() => navigate(`/expense/${item.id}`)}
                    className="glass-panel p-4 flex items-center justify-between hover:bg-white/[0.08] transition cursor-pointer border border-[var(--border-light)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                        <i className="fa-solid fa-receipt text-blue-500 text-sm"></i>
                      </div>
                      <div className="min-w-0">
                        <h5 className="font-bold text-sm text-[var(--title-color)] truncate">{item.description}</h5>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 truncate">
                          Paid by <span className="text-[var(--title-color)] font-semibold">{payer?.name || 'Deleted User'}</span>
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-sm font-bold block text-[var(--title-color)]">₹{item.amount.toFixed(2)}</span>
                      <span className={`text-[10px] font-bold block mt-0.5 ${positionClass}`}>{positionText}</span>
                    </div>
                  </div>
                );
              } else {
                // Settlement Row in Timeline
                const debtor = getMemberProfile(item.payer_id);
                const creditor = getMemberProfile(item.receiver_id);
                const isReceiver = item.receiver_id === profile?.id;

                let iconType = 'check';
                let iconColor = 'text-green-500';
                let iconContainer = 'bg-green-500/10 border-green-500/20';
                
                if (item.status === 'pending_approval' || item.status === 'pending') {
                  iconType = 'clock';
                  iconColor = 'text-amber-500';
                  iconContainer = 'bg-amber-500/10 border-amber-500/20';
                } else if (item.status === 'rejected') {
                  iconType = 'xmark';
                  iconColor = 'text-red-500';
                  iconContainer = 'bg-red-500/10 border-red-500/20';
                }

                return (
                  <div
                    key={`settle-${item.id}`}
                    className="glass-panel p-4 flex items-center justify-between border border-[var(--border-light)] relative overflow-hidden bg-white/[0.01]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconContainer}`}>
                        <i className={`fa-solid fa-${iconType} ${iconColor} text-sm`}></i>
                      </div>
                      <div className="min-w-0">
                        <h5 className="font-bold text-xs">
                          {item.status === 'completed' ? (
                            <span className="text-[var(--brand-success)] font-bold flex items-center gap-1">
                              <i className="fa-solid fa-circle-check"></i> Settlement Completed
                            </span>
                          ) : item.status === 'rejected' ? (
                            <span className="text-red-500 font-bold flex items-center gap-1">
                              <i className="fa-solid fa-circle-xmark"></i> Settlement Rejected
                            </span>
                          ) : (
                            <span className="text-[var(--brand-warning)] font-bold flex items-center gap-1">
                              <i className="fa-solid fa-clock"></i> Settlement Pending
                            </span>
                          )}
                        </h5>
                        <p className="text-xs text-[var(--description-color)] font-medium mt-1">
                          {debtor?.name} paid {creditor?.name} <strong className="text-[var(--title-color)]">₹{item.amount.toFixed(2)}</strong>
                        </p>
                        <p className="text-[10px] text-[var(--date-color)] font-medium mt-1">
                          via <span className="uppercase">{item.method}</span> • {item.status === 'completed' && item.settled_at ? `Completed on ${new Date(item.settled_at).toLocaleDateString()}` : `Logged on ${new Date(item.created_at).toLocaleDateString()}`}
                        </p>
                      </div>
                    </div>

                    <div className="text-right flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border shadow-sm ${
                          item.status === 'completed'
                            ? 'bg-[var(--brand-success)]/10 text-[var(--brand-success)] border-[var(--brand-success)]/20'
                            : item.status === 'rejected'
                            ? 'bg-red-500/10 text-red-500 border-red-500/20'
                            : 'bg-[var(--brand-warning)]/10 text-[var(--brand-warning)] border-[var(--brand-warning)]/20'
                        }`}
                      >
                        {item.status === 'pending_approval' ? 'pending approval' : item.status}
                      </span>
                      {(item.status === 'pending' || item.status === 'pending_approval') && isReceiver && (
                        <div className="flex gap-1 mt-1">
                          <button
                            onClick={() => handleApproveSettlement(item.id)}
                            className="px-2 py-0.5 bg-[var(--brand-success)] text-white text-[9px] font-bold rounded hover:opacity-90 transition shadow-sm shadow-green-500/15"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => handleRejectSettlement(item.id)}
                            className="px-2 py-0.5 bg-red-500 text-white text-[9px] font-bold rounded hover:opacity-90 transition shadow-sm shadow-red-500/15"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }
            })
          )}
        </div>
      )}

      {/* Settlement Center Tab */}
      {activeTab === 'balances' && (
        <div className="space-y-4">
          
          {/* Grid showing Outstanding Balance, Settled Amount, and Progress Percentage */}
          <div className="grid grid-cols-3 gap-3">
            <div className="glass-panel p-4 text-center">
              <span className="text-[10px] uppercase font-bold text-white/40 block">Outstanding</span>
              <span className={`text-sm font-bold ${userPosition > 0 ? 'text-brand-success' : userPosition < 0 ? 'text-brand-warning' : 'text-white/40'}`}>
                {userPosition > 0 ? `+₹${userPosition.toFixed(2)}` : userPosition < 0 ? `-₹${Math.abs(userPosition).toFixed(2)}` : '₹0.00'}
              </span>
            </div>
            <div className="glass-panel p-4 text-center">
              <span className="text-[10px] uppercase font-bold text-white/40 block">Total Settled</span>
              <span className="text-sm font-bold text-brand-success">
                ₹{totalSettled.toFixed(2)}
              </span>
            </div>
            <div className="glass-panel p-4 text-center">
              <span className="text-[10px] uppercase font-bold text-white/40 block">Progress</span>
              <span className="text-sm font-bold text-brand-accent">
                {settlementProgress.toFixed(0)}%
              </span>
            </div>
          </div>

          {/* V2 Fully Settled Completion Banner */}
          {isFullySettled && (
            <div className="glass-panel p-6 text-center border border-brand-success/20 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-brand-success/10 rounded-full blur-2xl pointer-events-none"></div>
              <span className="text-4xl block mb-2">🎉</span>
              <h3 className="text-lg font-bold text-brand-success">Fully Settled</h3>
              <p className="text-xs text-white/50 mt-1">Progress = 100% • All balances clear</p>
            </div>
          )}

          {/* Simplified balances (only show if not fully settled) */}
          {!isFullySettled && (
            <div className="glass-panel p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold uppercase text-white/40 tracking-wider">Simplified Balances</h3>
                <p className="text-xs text-white/30">Fewest transactions required to settle up</p>
              </div>

              <div className="space-y-3">
                {simplifiedDebts.map((debt, idx) => {
                  const debtor = getMemberProfile(debt.from);
                  const creditor = getMemberProfile(debt.to);
                  const isMyDebt = debt.from === profile?.id;
                  const isCreditor = debt.to === profile?.id;

                  const pendingSettle = settlements.find(
                    (s) => s.status === 'pending_approval' && s.payer_id === debt.from && s.receiver_id === debt.to
                  );

                  return (
                    <div key={idx} className="p-3.5 rounded-xl border border-white/5 bg-white/[0.01] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-white/80">
                          {pendingSettle && isCreditor ? (
                            <span>
                              <span className="font-bold text-white">{debtor?.name}</span> paid <span className="font-bold text-brand-success">₹{pendingSettle.amount.toFixed(2)}</span>
                            </span>
                          ) : (
                            <span>
                              <span className="font-bold text-white">{debtor?.name}</span> owes <span className="text-brand-success font-bold">{creditor?.name}</span> ₹{debt.amount.toFixed(2)}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isMyDebt && (
                          pendingSettle ? (
                            <span className="text-xs font-semibold text-brand-warning flex items-center gap-1 bg-brand-warning/10 border border-brand-warning/20 px-2.5 py-1.5 rounded-md">
                              <i className="fa-solid fa-clock"></i> Paid Awaiting Approval
                            </span>
                          ) : (
                            <button
                              onClick={() => {
                                setSelectedDebt(debt);
                                setSettleAmount(debt.amount.toString());
                                setIsSettleOpen(true);
                              }}
                              className="text-[10px] bg-brand-accent text-white px-2.5 py-1.5 rounded-md font-semibold tracking-wide hover:opacity-90 transition"
                            >
                              Settle Up
                            </button>
                          )
                        )}
                        {!isMyDebt && isCreditor && (
                          pendingSettle ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => handleApproveSettlement(pendingSettle.id)}
                                className="text-[10px] bg-brand-success text-white px-2.5 py-1.5 rounded-md font-semibold tracking-wide hover:opacity-90 transition shadow-md shadow-brand-success/15"
                              >
                                Approve Payment
                              </button>
                              <button
                                onClick={() => handleRejectSettlement(pendingSettle.id)}
                                className="text-[10px] bg-red-500 text-white px-2.5 py-1.5 rounded-md font-semibold tracking-wide hover:opacity-90 transition shadow-md shadow-red-500/15"
                              >
                                Reject Payment
                              </button>
                            </div>
                          ) : null
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Settlement Records List (Fetched from Supabase and rendered) */}
          <div className="glass-panel p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold uppercase text-white/40 tracking-wider">Settlement Records</h3>
              <p className="text-xs text-white/30">Status and approval tracking for transactions</p>
            </div>

            {settlements.length === 0 ? (
              <div className="text-center text-xs text-white/40 py-4">
                No settlement records logged yet.
              </div>
            ) : (
              <div className="space-y-3">
                {settlements.map((settlement) => {
                  const debtor = getMemberProfile(settlement.payer_id);
                  const creditor = getMemberProfile(settlement.receiver_id);
                  const isReceiver = settlement.receiver_id === profile?.id;
                  const isPayer = settlement.payer_id === profile?.id;

                  // Determine status text
                  let statusText = 'Completed';
                  let statusColor = 'bg-[var(--brand-success)]/10 text-[var(--brand-success)] border-[var(--brand-success)]/20';

                  if (settlement.status === 'pending_approval' || settlement.status === 'pending') {
                    if (isPayer || isReceiver) {
                      statusText = 'Paid Awaiting Approval';
                      statusColor = 'bg-[var(--brand-warning)]/10 text-[var(--brand-warning)] border-[var(--brand-warning)]/20';
                    } else {
                      statusText = 'Pending Approval';
                      statusColor = 'bg-[var(--border-color)] text-[var(--text-secondary)] border-[var(--border-color)]';
                    }
                  } else if (settlement.status === 'rejected') {
                    statusText = 'Rejected';
                    statusColor = 'bg-red-500/10 text-red-500 border-red-500/20';
                  }

                  return (
                    <div
                      key={settlement.id}
                      className="p-3.5 rounded-xl border border-[var(--border-light)] bg-white/[0.01] flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shadow-sm shrink-0 text-xs ${
                          settlement.status === 'completed' ? 'bg-green-500/10 border-green-500/20' :
                          settlement.status === 'rejected' ? 'bg-red-500/10 border-red-500/20' :
                          'bg-amber-500/10 border-amber-500/20'
                        }`}>
                          {settlement.status === 'completed' ? (
                            <i className="fa-solid fa-check text-green-500"></i>
                          ) : settlement.status === 'rejected' ? (
                            <i className="fa-solid fa-xmark text-red-500"></i>
                          ) : (
                            <i className="fa-solid fa-clock text-amber-500"></i>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--title-color)]">
                            {debtor?.name} paid {creditor?.name} <span className="text-[var(--title-color)] font-extrabold">₹{settlement.amount.toFixed(2)}</span>
                          </p>
                          <p className="text-[10px] text-[var(--text-secondary)] font-medium mt-0.5">
                            via <span className="uppercase">{settlement.method}</span> • {settlement.status === 'completed' && settlement.settled_at ? `Completed on ${new Date(settlement.settled_at).toLocaleDateString()}` : `Logged on ${new Date(settlement.created_at).toLocaleDateString()}`}
                          </p>
                        </div>
                      </div>

                      <div className="text-right flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border shadow-sm ${statusColor}`}
                        >
                          {statusText}
                        </span>
                        {(settlement.status === 'pending' || settlement.status === 'pending_approval') && isReceiver && (
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleApproveSettlement(settlement.id)}
                              className="px-2 py-0.5 bg-[var(--brand-success)] text-white text-[9px] font-bold rounded hover:opacity-90 transition shadow-sm shadow-green-500/15"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleRejectSettlement(settlement.id)}
                              className="px-2 py-0.5 bg-red-500 text-white text-[9px] font-bold rounded hover:opacity-90 transition shadow-sm shadow-red-500/15"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Group member balance cards */}
          <div className="glass-panel p-5 space-y-4">
            <h4 className="font-bold text-sm text-white/40 uppercase tracking-wider">Member Balances</h4>
            <div className="space-y-3">
              {members.map((member) => {
                const balance = netBalances[member.id] || 0;
                const isSelf = member.id === profile?.id;

                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.02] border border-white/5"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={member.avatar_url || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=80&q=80'}
                        className="w-8 h-8 rounded-full object-cover border border-white/10"
                        alt={member.name}
                      />
                      <div>
                        <p className="text-xs font-bold">
                          {member.name} {isSelf && '(You)'}
                        </p>
                        <p
                          className={`text-[10px] font-semibold ${
                            balance > 0 ? 'text-brand-success' : balance < 0 ? 'text-brand-warning' : 'text-white/40'
                          }`}
                        >
                          {balance > 0 ? 'Owed' : balance < 0 ? 'Owes' : 'Settled'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        balance > 0 ? 'text-brand-success' : balance < 0 ? 'text-brand-warning' : 'text-white/40'
                      }`}
                    >
                      {balance > 0 ? `+₹${balance.toFixed(2)}` : balance < 0 ? `-₹${Math.abs(balance).toFixed(2)}` : '₹0.00'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal - Invite Member */}
      {isInviteOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--overlay-bg)] backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel p-6 w-full max-w-sm space-y-6 relative border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="text-lg font-bold">Invite Squad Member</h3>
              <button onClick={() => setIsInviteOpen(false)} className="text-white/60 hover:text-white">
                <i className="fa-solid fa-times text-lg"></i>
              </button>
            </div>

            {inviteError && (
              <div className="p-3 bg-brand-warning/10 border border-brand-warning/20 text-brand-warning text-xs rounded-xl">
                {inviteError}
              </div>
            )}

            {inviteSuccess && (
              <div className="p-3 bg-brand-success/10 border border-brand-success/20 text-brand-success text-xs rounded-xl">
                {inviteSuccess}
              </div>
            )}

            <form onSubmit={handleInviteUser} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Member Split ID
                </label>
                <input
                  type="text"
                  value={inviteSearch}
                  onChange={(e) => setInviteSearch(e.target.value)}
                  className="w-full glass-input px-4 py-3 text-sm"
                  placeholder="e.g. SP-839201"
                />
              </div>

              <button
                type="submit"
                className="w-full grad-accent py-3.5 rounded-xl font-semibold shadow-lg shadow-brand-accent/20 hover:opacity-95 transition text-sm"
              >
                Add Member
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal - Add Expense */}
      {isExpenseOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--overlay-bg)] backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="glass-panel p-6 w-full max-w-lg space-y-6 relative border border-white/10 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="text-lg font-bold">Log New Expense</h3>
              <button onClick={() => setIsExpenseOpen(false)} className="text-white/60 hover:text-white">
                <i className="fa-solid fa-times text-lg"></i>
              </button>
            </div>

            {expenseError && (
              <div className="p-3 bg-brand-warning/10 border border-brand-warning/20 text-brand-warning text-xs rounded-xl">
                {expenseError}
              </div>
            )}

            <form onSubmit={handleAddExpense} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                    Amount (₹ INR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    className="w-full glass-input px-4 py-3 text-sm"
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                    Paid By
                  </label>
                  <select
                    value={expensePaidBy}
                    onChange={(e) => setExpensePaidBy(e.target.value)}
                    className="w-full glass-input px-4 py-3 text-sm text-white/80 bg-[var(--dropdown-bg)]"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.id === profile?.id && '(You)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Description
                </label>
                <input
                  type="text"
                  value={expenseDesc}
                  onChange={(e) => setExpenseDesc(e.target.value)}
                  className="w-full glass-input px-4 py-3 text-sm"
                  placeholder="e.g. Dinner takeout"
                />
              </div>

              <ReceiptUploader onUploadComplete={(url) => setExpenseReceipt(url)} />

              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Split Type
                </label>
                <div className="flex gap-2">
                  {(['equal', 'percentage', 'exact'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setExpenseSplitType(type)}
                      className={`flex-1 py-2 text-xs rounded-xl border font-medium transition ${
                        expenseSplitType === type
                          ? 'border-brand-accent bg-brand-accent/20 text-white font-semibold'
                          : 'border-white/8 bg-white/4 text-white/60 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      <span className="capitalize">{type}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Split Participants & Weights
                </label>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {members.map((m) => {
                    const isSelected = selectedParticipants.includes(m.id);
                    return (
                      <div
                        key={m.id}
                        className={`flex items-center justify-between p-2.5 rounded-xl border transition ${
                          isSelected ? 'bg-white/5 border-white/10' : 'bg-transparent border-transparent opacity-50'
                        }`}
                      >
                        <div
                          className="flex items-center gap-3 cursor-pointer flex-1"
                          onClick={() => handleToggleParticipant(m.id)}
                        >
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              isSelected ? 'border-brand-accent bg-brand-accent' : 'border-white/20'
                            }`}
                          >
                            {isSelected && <i className="fa-solid fa-check text-[10px] text-white"></i>}
                          </div>
                          <span className="text-xs font-medium">{m.name}</span>
                        </div>

                        {isSelected && expenseSplitType !== 'equal' && (
                          <div className="relative w-28">
                            <input
                              type="number"
                              step="any"
                              value={splitInputs[m.id] || ''}
                              onChange={(e) =>
                                setSplitInputs({ ...splitInputs, [m.id]: e.target.value })
                              }
                              className="w-full glass-input px-3 py-1.5 text-xs text-right pr-6"
                              placeholder="0"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-white/40">
                              {expenseSplitType === 'percentage' ? '%' : '₹'}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingExpense}
                className="w-full grad-accent py-3.5 rounded-xl font-semibold shadow-lg shadow-brand-accent/20 hover:opacity-95 transition text-sm flex items-center justify-center gap-2"
              >
                {submittingExpense ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin"></i> Submitting...
                  </>
                ) : (
                  'Log Expense'
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal - Settle Up Modal (V2: Amount, Method, Status pending/completed) */}
      {isSettleOpen && selectedDebt && (
        <div className="fixed inset-0 z-50 bg-[var(--overlay-bg)] backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel p-6 w-full max-w-sm space-y-6 relative border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="text-lg font-bold">Confirm Settlement</h3>
              <button
                onClick={() => {
                  setIsSettleOpen(false);
                  setSelectedDebt(null);
                  setSettleError(null);
                }}
                className="text-white/60 hover:text-white"
              >
                <i className="fa-solid fa-times text-lg"></i>
              </button>
            </div>

            {settleError && (
              <div className="p-3 bg-brand-warning/10 border border-brand-warning/20 text-brand-warning text-xs rounded-xl">
                {settleError}
              </div>
            )}

            <div className="p-4 rounded-2xl bg-white/5 border border-white/5 text-center">
              <p className="text-xs text-white/40 uppercase tracking-wider font-semibold">Total Outstanding</p>
              <h4 className="text-2xl font-bold text-brand-success">₹{selectedDebt.amount.toFixed(2)}</h4>
              <p className="text-xs text-white/60 mt-1">
                Paying <span className="font-semibold text-white">{getMemberProfile(selectedDebt.to)?.name}</span>
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Settlement Amount (₹ INR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={selectedDebt.amount}
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full glass-input px-4 py-3 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    { key: 'cash', label: '💵 Cash' },
                    { key: 'upi', label: '📱 UPI' },
                    { key: 'bank_transfer', label: '🏦 Bank' },
                  ].map((m) => (
                    <button
                      key={m.key}
                      onClick={() => setSettleMethod(m.key as any)}
                      type="button"
                      className={`p-2.5 rounded-xl border text-xs font-semibold transition ${
                        settleMethod === m.key
                          ? 'border-brand-accent bg-brand-accent/20 text-white shadow-lg shadow-brand-accent/15'
                          : 'border-white/8 bg-white/4 text-white/60 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={handleRecordSettlement}
                disabled={submittingSettlement}
                className="w-full bg-brand-success text-white py-3.5 rounded-xl font-semibold shadow-lg shadow-brand-success/20 hover:opacity-95 transition text-sm flex items-center justify-center gap-2"
              >
                {submittingSettlement ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin"></i> Recording...
                  </>
                ) : (
                  'Confirm Settlement'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};
export default GroupDetails;
