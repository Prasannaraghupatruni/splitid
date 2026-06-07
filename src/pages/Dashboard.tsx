import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import supabase from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Layout } from '../components/Layout';
import { calculateGroupMetrics, Profile } from '../utils/debtEngine';

interface GroupData {
  id: string;
  name: string;
  avatar_url: string | null;
  category: string;
  created_at: string;
  invite_code: string;
  memberCount: number;
  userPosition: number;
  totalExpenses: number;
  totalSettled: number;
  progress: number;
  hasPendingApproval: boolean;
  lastSettlementDate: string | null;
}

export const Dashboard: React.FC = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();
  
  const [groups, setGroups] = useState<GroupData[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Dashboard stats
  const [netBalance, setNetBalance] = useState(0);
  const [totalOwed, setTotalOwed] = useState(0);
  const [totalOwing, setTotalOwing] = useState(0);

  // Secondary summary card stats
  const [groupCount, setGroupCount] = useState(0);
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);
  const [pendingPaymentsSum, setPendingPaymentsSum] = useState(0);
  const [pendingCollectionsCount, setPendingCollectionsCount] = useState(0);
  const [pendingCollectionsSum, setPendingCollectionsSum] = useState(0);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);

  // Global stats strip
  const [globalStats, setGlobalStats] = useState({
    groups: 0,
    expenses: 0,
    members: 0,
    settlements: 0
  });

  // Recent Activity state
  const [recentActivities, setRecentActivities] = useState<any[]>([]);

  // Chart weeks state
  const [chartWeeks, setChartWeeks] = useState<any[]>([]);
  const [maxChartVal, setMaxChartVal] = useState(1);

  // Group creation modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupCategory, setNewGroupCategory] = useState('trip');
  const [memberSearch, setMemberSearch] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [stagedMembers, setStagedMembers] = useState<Profile[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const fetchDashboardData = async () => {
    if (!profile) return;
    try {
      setLoading(true);

      // 1. Fetch group memberships of current user
      const { data: memberRows, error: memberError } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('user_id', profile.id);

      if (memberError) throw memberError;

      if (!memberRows || memberRows.length === 0) {
        setGroups([]);
        setNetBalance(0);
        setTotalOwed(0);
        setTotalOwing(0);
        return;
      }

      const groupIds = memberRows.map((row) => row.group_id);

      // 2. Fetch full data for these groups
      const { data: groupRows, error: groupError } = await supabase
        .from('groups')
        .select('*')
        .in('id', groupIds);

      if (groupError) throw groupError;

      // Fetch all memberships for these groups (to compute member count)
      const { data: allMemberships, error: membershipsError } = await supabase
        .from('group_members')
        .select('group_id, user_id, joined_at')
        .in('group_id', groupIds);

      if (membershipsError) throw membershipsError;

      // Fetch all expenses and splits for these groups
      const { data: allExpenses, error: expensesError } = await supabase
        .from('expenses')
        .select('*')
        .in('group_id', groupIds);

      if (expensesError) throw expensesError;

      const expenseIds = allExpenses?.map((e) => e.id) || [];

      const { data: allSplits, error: splitsError } = await supabase
        .from('expense_splits')
        .select('*')
        .in('expense_id', expenseIds);

      if (splitsError) throw splitsError;

      // Fetch all settlements
      const { data: allSettlements, error: settlementsError } = await supabase
        .from('settlements')
        .select('*')
        .in('group_id', groupIds);

      if (settlementsError) throw settlementsError;

      // Accumulators for global stats
      let runningOwed = 0;
      let runningOwing = 0;

      const computedGroups: GroupData[] = groupRows.map((g) => {
        const groupMemberIds = allMemberships
          .filter((m) => m.group_id === g.id)
          .map((m) => m.user_id);
        const groupExpenses = allExpenses.filter((e) => e.group_id === g.id);
        const groupSplits = allSplits.filter((s) =>
          groupExpenses.some((e) => e.id === s.expense_id)
        );
        const groupSettlements = allSettlements.filter((s) => s.group_id === g.id);

        // Run debt calculation using V2 metrics engine
        const metrics = calculateGroupMetrics(
          groupMemberIds,
          groupExpenses,
          groupSplits,
          groupSettlements,
          profile.id
        );

        const userPos = metrics.outstandingBalance;

        if (userPos > 0) {
          runningOwed += userPos;
        } else if (userPos < 0) {
          runningOwing += Math.abs(userPos);
        }

        // Find if there are any pending approval settlements in this group
        const hasPendingApproval = groupSettlements.some((s) => s.status === 'pending_approval');
        
        // Find the last settlement date in this group (completed status)
        const completedSettlements = groupSettlements.filter((s) => s.status === 'completed');
        let lastSettlementDate = null;
        if (completedSettlements.length > 0) {
          const dates = completedSettlements.map((s) => new Date(s.settled_at || s.created_at).getTime());
          lastSettlementDate = new Date(Math.max(...dates)).toLocaleDateString();
        }

        return {
          id: g.id,
          name: g.name,
          avatar_url: g.avatar_url,
          category: g.category,
          created_at: g.created_at,
          invite_code: g.invite_code,
          memberCount: groupMemberIds.length,
          userPosition: userPos,
          totalExpenses: metrics.totalExpenses,
          totalSettled: metrics.totalSettled,
          progress: metrics.settlementProgress,
          hasPendingApproval,
          lastSettlementDate,
        };
      });

      // Calculate secondary stats
      const userPendingPayments = allSettlements.filter(s => s.payer_id === profile.id && s.status === 'pending_approval');
      const userPendingCollections = allSettlements.filter(s => s.receiver_id === profile.id && s.status === 'pending_approval');

      setGroupCount(groupIds.length);
      setPendingPaymentsCount(userPendingPayments.length);
      setPendingPaymentsSum(userPendingPayments.reduce((sum, s) => sum + Number(s.amount), 0));
      setPendingCollectionsCount(userPendingCollections.length);
      setPendingCollectionsSum(userPendingCollections.reduce((sum, s) => sum + Number(s.amount), 0));

      // Calculate distinct user profiles for name resolution
      const distinctUserIds = Array.from(new Set([
        ...allMemberships.map(m => m.user_id),
        ...allExpenses.map(e => e.paid_by),
        ...allSettlements.map(s => s.payer_id),
        ...allSettlements.map(s => s.receiver_id)
      ]));

      const { data: memberProfiles, error: profilesError } = await supabase
        .from('profiles')
        .select('*')
        .in('id', distinctUserIds);

      if (profilesError) throw profilesError;

      const profileMap = new Map((memberProfiles || []).map(p => [p.id, p.name]));
      const groupMap = new Map((groupRows || []).map(g => [g.id, g.name]));

      // Assemble recent activities
      const events: any[] = [];

      groupRows.forEach((g) => {
        events.push({
          id: `group-created-${g.id}`,
          type: 'group_created',
          title: 'Group Created',
          description: `Squad "${g.name}" initialized`,
          date: new Date(g.created_at),
          iconElement: <i className="fa-solid fa-folder-plus text-brand-accent text-[11px]"></i>
        });
      });

      allMemberships.forEach((m) => {
        const memberName = profileMap.get(m.user_id) || 'A member';
        const groupName = groupMap.get(m.group_id) || 'the group';
        events.push({
          id: `member-joined-${m.group_id}-${m.user_id}`,
          type: 'member_joined',
          title: 'Member Joined',
          description: `${memberName} joined "${groupName}"`,
          date: new Date(m.joined_at),
          iconElement: <i className="fa-solid fa-user-plus text-brand-accent text-[11px]"></i>
        });
      });

      allExpenses.forEach((e) => {
        const payerName = profileMap.get(e.paid_by) || 'Someone';
        const groupName = groupMap.get(e.group_id) || 'the group';
        events.push({
          id: `expense-added-${e.id}`,
          type: 'expense',
          title: 'Expense Added',
          description: `${payerName} logged "${e.description}" of ₹${Number(e.amount).toFixed(2)} in "${groupName}"`,
          date: new Date(e.created_at),
          iconElement: <i className="fa-solid fa-receipt text-blue-500 text-[11px]"></i>
        });
      });

      allSettlements.forEach((s) => {
        const payerName = profileMap.get(s.payer_id) || 'Someone';
        const receiverName = profileMap.get(s.receiver_id) || 'Someone';
        const groupName = groupMap.get(s.group_id) || 'the group';
        
        let title = 'Settlement Completed';
        let type = 'settlement';
        let icon = <i className="fa-solid fa-check text-green-500 text-[11px]"></i>;
        let desc = `${payerName} paid ${receiverName} ₹${Number(s.amount).toFixed(2)} via ${s.method.toUpperCase()} in "${groupName}"`;
        
        if (s.status === 'pending_approval') {
          title = 'Settlement Pending Approval';
          type = 'settlement_pending';
          icon = <i className="fa-solid fa-clock text-amber-500 text-[11px]"></i>;
          desc = `${payerName} paid ${receiverName} ₹${Number(s.amount).toFixed(2)} via ${s.method.toUpperCase()} in "${groupName}" (Awaiting Approval)`;
        } else if (s.status === 'rejected') {
          title = 'Settlement Rejected';
          type = 'settlement_rejected';
          icon = <i className="fa-solid fa-xmark text-red-500 text-[11px]"></i>;
          desc = `${payerName}'s payment of ₹${Number(s.amount).toFixed(2)} to ${receiverName} was rejected`;
        }

        events.push({
          id: `settlement-${s.id}`,
          type,
          title,
          description: desc,
          date: new Date(s.settled_at || s.created_at),
          iconElement: icon
        });
      });

      events.sort((a, b) => b.date.getTime() - a.date.getTime());
      setRecentActivities(events.slice(0, 5));

      const pendingCollections = allSettlements.filter(
        (s) => s.status === 'pending_approval' && s.receiver_id === profile.id
      );
      setPendingActionsCount(pendingCollections.length);

      // Calculate global stats strip
      setGlobalStats({
        groups: groupIds.length,
        expenses: allExpenses.length,
        members: distinctUserIds.length,
        settlements: allSettlements.filter(s => s.status === 'completed').length
      });

      // Calculate monthly activity weeks (last 4 weeks)
      const nowMs = Date.now();
      const oneWeekMs = 7 * 24 * 60 * 60 * 1000;
      
      const weeks = [
        { label: '3 Wks Ago', start: nowMs - 4 * oneWeekMs, end: nowMs - 3 * oneWeekMs, spending: 0, collected: 0 },
        { label: '2 Wks Ago', start: nowMs - 3 * oneWeekMs, end: nowMs - 2 * oneWeekMs, spending: 0, collected: 0 },
        { label: 'Last Week', start: nowMs - 2 * oneWeekMs, end: nowMs - 1 * oneWeekMs, spending: 0, collected: 0 },
        { label: 'This Week', start: nowMs - 1 * oneWeekMs, end: nowMs, spending: 0, collected: 0 },
      ];

      const expenseMap = new Map(allExpenses.map(e => [e.id, e]));
      
      allSplits.forEach((split) => {
        if (split.user_id !== profile.id) return;
        const exp = expenseMap.get(split.expense_id);
        if (!exp) return;
        const t = new Date(exp.created_at).getTime();
        const wk = weeks.find(w => t >= w.start && t < w.end);
        if (wk) {
          wk.spending += Number(split.amount);
        }
      });

      allSettlements.forEach((settlement) => {
        if (settlement.status !== 'completed') return;
        if (settlement.receiver_id !== profile.id) return;
        const t = new Date(settlement.settled_at || settlement.created_at).getTime();
        const wk = weeks.find(w => t >= w.start && t < w.end);
        if (wk) {
          wk.collected += Number(settlement.amount);
        }
      });

      setChartWeeks(weeks);
      const maxVal = Math.max(...weeks.map(w => Math.max(w.spending, w.collected)), 1);
      setMaxChartVal(maxVal);

      setGroups(computedGroups);
      setTotalOwed(runningOwed);
      setTotalOwing(runningOwing);
      setNetBalance(runningOwed - runningOkayOwing(runningOwing));
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  // Safe helper to return standard absolute values
  const runningOkayOwing = (val: number) => val;

  useEffect(() => {
    if (profile) {
      fetchDashboardData();
    }
  }, [profile]);

  // Search profile by Split ID
  const handleSearchMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    if (!memberSearch) return;

    let cleanSearch = memberSearch.trim().toUpperCase();
    if (!cleanSearch.startsWith('SP-')) {
      cleanSearch = `SP-${cleanSearch}`;
    }

    if (profile && cleanSearch === profile.public_user_id) {
      setSearchError("You can't add yourself to the staged list.");
      return;
    }

    if (stagedMembers.some((m) => m.public_user_id === cleanSearch)) {
      setSearchError('User is already added.');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('public_user_id', cleanSearch)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        setSearchError(`Split ID ${cleanSearch} not found.`);
        return;
      }

      setStagedMembers([...stagedMembers, data as Profile]);
      setMemberSearch('');
    } catch (err) {
      console.error('Search error:', err);
      setSearchError('Error searching database.');
    }
  };

  // Remove staged member
  const handleRemoveStaged = (id: string) => {
    setStagedMembers(stagedMembers.filter((m) => m.id !== id));
  };

  // Create group
  const handleCreateGroup = async () => {
    if (!newGroupName.trim() || !profile) return;

    try {
      setCreatingGroup(true);
      const inviteCode = `inv_${Math.random().toString(36).substring(2, 9)}`;

      // 1. Insert Group
      const { data: newGroup, error: groupErr } = await supabase
        .from('groups')
        .insert({
          name: newGroupName.trim(),
          category: newGroupCategory,
          created_by: profile.id,
          invite_code: inviteCode,
        })
        .select()
        .single();

      if (groupErr) throw groupErr;

      // 2. Insert memberships (creator + all staged)
      const memberships = [
        { group_id: newGroup.id, user_id: profile.id },
        ...stagedMembers.map((m) => ({ group_id: newGroup.id, user_id: m.id })),
      ];

      const { error: membersErr } = await supabase
        .from('group_members')
        .insert(memberships);

      if (membersErr) throw membersErr;

      // Reset states and refresh
      setNewGroupName('');
      setStagedMembers([]);
      setIsModalOpen(false);
      fetchDashboardData();
      
      // Navigate to the newly created group page
      navigate(`/group/${newGroup.id}`);
    } catch (err) {
      console.error('Error creating group:', err);
      alert('Unable to create squad. Insufficient permissions or network error.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good Morning';
    if (hours < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const formatActivityDate = (date: Date) => {
    const day = date.getDate();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[date.getMonth()];
    const year = date.getFullYear();
    let hours = date.getHours();
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    return `${day} ${month} ${year} • ${hours}:${minutes} ${ampm}`;
  };

  const formatBarLabel = (val: number) => {
    if (val === 0) return '₹0';
    if (val >= 1000) return `₹${(val / 1000).toFixed(1)}k`;
    return `₹${val.toFixed(0)}`;
  };

  const formatYAxisTick = (val: number) => {
    if (val === 0) return '₹0';
    if (val >= 100000) return `₹${(val / 100000).toFixed(0)}L`;
    if (val >= 1000) return `₹${(val / 1000).toFixed(0)}k`;
    return `₹${val.toFixed(0)}`;
  };

  const getWeekDateRangeString = (startMs: number, endMs: number) => {
    const start = new Date(startMs);
    const end = new Date(endMs);
    const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    return `${start.toLocaleDateString(undefined, options)} - ${end.toLocaleDateString(undefined, options)}`;
  };

  const firstName = profile?.name ? profile.name.split(' ')[0] : 'Squad Member';

  const totalSpent = chartWeeks.reduce((acc, wk) => acc + wk.spending, 0);
  const totalCollected = chartWeeks.reduce((acc, wk) => acc + wk.collected, 0);
  const netBalanceChart = totalCollected - totalSpent;
  const yTicks = [
    maxChartVal,
    maxChartVal * 0.75,
    maxChartVal * 0.5,
    maxChartVal * 0.25,
    0
  ];

  return (
    <Layout>
      {/* Personalized Greeting */}
      <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[var(--title-color)]">
            {getGreeting()}, {firstName} 👋
          </h2>
          <div className="flex items-center gap-3 mt-1.5 text-xs text-[var(--text-secondary)] font-semibold">
            <span className="flex items-center gap-1">
              <i className="fa-solid fa-users text-[var(--brand-accent)]"></i>
              <strong>{groups.length}</strong> active groups
            </span>
            <span className="w-1 h-1 rounded-full bg-[var(--border-color)]"></span>
            <span className="flex items-center gap-1">
              <i className="fa-solid fa-bell text-[var(--brand-warning)] animate-pulse"></i>
              <strong>{pendingActionsCount}</strong> pending actions
            </span>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-panel p-6 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-[var(--brand-accent)]/10 rounded-full blur-2xl transition-all group-hover:bg-[var(--brand-accent)]/20"></div>
          <p className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">Net Balance</p>
          <h3 className={`text-3xl font-extrabold mt-2 ${netBalance >= 0 ? 'text-[var(--brand-success)]' : 'text-[var(--brand-warning)]'}`}>
            {netBalance >= 0 ? `+₹${netBalance.toFixed(2)}` : `-₹${Math.abs(netBalance).toFixed(2)}`}
          </h3>
          <p className="text-xs text-[var(--text-secondary)] mt-2.5 flex items-center gap-1.5 font-medium">
            <i className={`fa-solid ${netBalance >= 0 ? 'fa-circle-arrow-up text-[var(--brand-success)]' : 'fa-circle-arrow-down text-[var(--brand-warning)]'}`}></i>
            {netBalance >= 0 ? 'You are net owed' : 'You are net owing'} across groups
          </p>
          <p className="text-[10px] text-[var(--text-secondary)] mt-2 font-semibold">Active Squads: {groupCount} groups</p>
        </div>
        
        <div className="glass-panel p-6 relative overflow-hidden">
          <p className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">Total You Owe</p>
          <h3 className="text-3xl font-extrabold mt-2 text-[var(--brand-warning)]">₹{totalOwing.toFixed(2)}</h3>
          <p className="text-xs text-[var(--text-secondary)] mt-2.5 flex items-center gap-1.5 font-medium">
            <i className="fa-solid fa-clock text-[var(--brand-warning)]"></i> Settle up at your convenience
          </p>
          <p className="text-[10px] text-[var(--text-secondary)] mt-2 font-semibold">Pending approval: {pendingPaymentsCount} payments (₹{pendingPaymentsSum.toFixed(2)})</p>
        </div>

        <div className="glass-panel p-6 relative overflow-hidden">
          <p className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">You Are Owed</p>
          <h3 className="text-3xl font-extrabold mt-2 text-[var(--brand-accent)]">₹{totalOwed.toFixed(2)}</h3>
          <p className="text-xs text-[var(--text-secondary)] mt-2.5 flex items-center gap-1.5 font-medium">
            <i className="fa-solid fa-hand-holding-dollar text-[var(--brand-accent)]"></i> Friends can settle via cash/UPI
          </p>
          <p className="text-[10px] text-[var(--text-secondary)] mt-2 font-semibold">Pending approval: {pendingCollectionsCount} collections (₹{pendingCollectionsSum.toFixed(2)})</p>
        </div>
      </div>

      {/* Monthly Activity & Recent Activity grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Monthly Activity */}
        <div className="glass-panel p-6 flex flex-col justify-between lg:h-[480px]">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="font-bold text-base text-[var(--title-color)]">Monthly Activity</h4>
                <p className="text-xs text-[var(--text-secondary)]">Visualized expenses vs collections (Last 4 weeks)</p>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold text-[var(--text-secondary)]">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[var(--brand-accent)]"></span> Spending</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[var(--brand-success)]"></span> Collected</span>
              </div>
            </div>

            {/* Monthly Totals Header */}
            <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-[var(--hover-bg-light)] border border-[var(--border-light)] mb-6 text-center">
              <div>
                <span className="text-[10px] uppercase font-bold text-[var(--text-secondary)] block tracking-wider">Total Spent</span>
                <span className="text-xs md:text-sm font-extrabold text-[var(--brand-accent)] mt-0.5 block truncate">
                  ₹{totalSpent.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </span>
              </div>
              <div className="border-l border-[var(--border-color)]">
                <span className="text-[10px] uppercase font-bold text-[var(--text-secondary)] block tracking-wider">Total Collected</span>
                <span className="text-xs md:text-sm font-extrabold text-[var(--brand-success)] mt-0.5 block truncate">
                  ₹{totalCollected.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </span>
              </div>
              <div className="border-l border-[var(--border-color)]">
                <span className="text-[10px] uppercase font-bold text-[var(--text-secondary)] block tracking-wider">Net Flow</span>
                <span className={`text-xs md:text-sm font-extrabold mt-0.5 block truncate ${netBalanceChart >= 0 ? 'text-[var(--brand-success)]' : 'text-[var(--brand-warning)]'}`}>
                  {netBalanceChart >= 0 ? '+' : ''}₹{netBalanceChart.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </span>
              </div>
            </div>

            {/* Chart Block */}
            <div className="h-[320px] flex flex-col justify-end">
              <div className="flex gap-2 h-[260px] items-end">
                {/* Y-Axis Labels */}
                <div className="flex flex-col justify-between h-full text-[9px] font-bold text-[var(--text-secondary)] select-none text-right w-11 shrink-0 pb-1 pr-1.5">
                  {yTicks.map((tick, i) => (
                    <span key={i}>{formatYAxisTick(tick)}</span>
                  ))}
                </div>

                {/* Chart Grid & Bars Area */}
                <div className="relative flex-1 h-full border-b border-l border-[var(--border-color)]">
                  {/* Horizontal Grid Lines */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                    <div className="border-t border-dashed border-[var(--border-color)]/30 w-full h-0"></div>
                    <div className="border-t border-dashed border-[var(--border-color)]/30 w-full h-0"></div>
                    <div className="border-t border-dashed border-[var(--border-color)]/30 w-full h-0"></div>
                    <div className="border-t border-dashed border-[var(--border-color)]/30 w-full h-0"></div>
                    <div className="h-0"></div>
                  </div>

                  {/* Bars Container */}
                  <div className="absolute inset-0 flex justify-around items-end px-1 md:px-3">
                    {chartWeeks.map((wk) => {
                      const maxBarHeightPx = 190;
                      const spendHeight = (wk.spending / maxChartVal) * maxBarHeightPx;
                      const collectHeight = (wk.collected / maxChartVal) * maxBarHeightPx;
                      
                      return (
                        <div key={wk.label} className="flex-1 flex flex-col items-center justify-end h-full group/col relative">
                          {/* Tooltip on hover (secondary info) */}
                          <div className="absolute bottom-full mb-1 bg-[var(--dropdown-bg)] border border-[var(--border-color)] rounded-lg p-2 opacity-0 group-hover/col:opacity-100 transition-opacity pointer-events-none text-[10px] leading-normal text-[var(--text-primary)] z-30 shadow-xl min-w-[140px]">
                            <div className="font-bold text-[var(--title-color)] mb-0.5">{wk.label} Activity</div>
                            <div className="text-[var(--text-secondary)] text-[9px] mb-1 font-semibold">{getWeekDateRangeString(wk.start, wk.end)}</div>
                            <div>Spent: ₹{wk.spending.toFixed(2)}</div>
                            <div className="text-[var(--brand-success)] font-semibold">Collected: ₹{wk.collected.toFixed(2)}</div>
                          </div>

                          {/* Side-by-side Bars */}
                          <div className="flex items-end gap-1 md:gap-2.5 w-full justify-center">
                            {/* Spending Bar Container */}
                            <div className="flex flex-col items-center justify-end">
                              {/* Direct Value Label */}
                              <span className="text-[9px] font-extrabold text-[var(--brand-accent)] pb-1 shrink-0 select-none">
                                {formatBarLabel(wk.spending)}
                              </span>
                              <div 
                                className="w-3.5 md:w-6 grad-accent rounded-t-sm transition-all duration-300"
                                style={{ height: `${Math.max(2, spendHeight)}px` }}
                              ></div>
                            </div>

                            {/* Collected Bar Container */}
                            <div className="flex flex-col items-center justify-end">
                              {/* Direct Value Label */}
                              <span className="text-[9px] font-extrabold text-[var(--brand-success)] pb-1 shrink-0 select-none">
                                {formatBarLabel(wk.collected)}
                              </span>
                              <div 
                                className="w-3.5 md:w-6 bg-gradient-to-t from-[var(--brand-success)] to-[var(--brand-success)]/80 rounded-t-sm transition-all duration-300"
                                style={{ height: `${Math.max(2, collectHeight)}px` }}
                              ></div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* X-Axis Labels Row */}
              <div className="flex mt-2 pl-[52px]">
                {chartWeeks.map((wk) => (
                  <div key={wk.label} className="flex-1 text-center text-[10px] text-[var(--text-secondary)] font-bold">
                    {wk.label}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="glass-panel p-6 flex flex-col justify-between lg:h-[480px]">
          <div>
            <h4 className="font-bold text-base mb-4 text-[var(--title-color)]">Recent Activity</h4>
            {recentActivities.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] py-6 text-center">No recent activity logged yet.</p>
            ) : (
              <div className="space-y-3">
                {recentActivities.map((act) => (
                  <div key={act.id} className="flex gap-3.5 items-start text-xs border-b border-[var(--border-color)] pb-3 last:border-0 last:pb-0">
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border shadow-sm text-xs ${
                      act.type === 'settlement' ? 'bg-green-500/10 border-green-500/20' :
                      act.type === 'settlement_pending' ? 'bg-amber-500/10 border-amber-500/20' :
                      act.type === 'settlement_rejected' ? 'bg-red-500/10 border-red-500/20' :
                      act.type === 'expense' ? 'bg-blue-500/10 border-blue-500/20' :
                      'bg-[var(--hover-bg-light)] border-[var(--border-light)]'
                    }`}>
                      {act.iconElement}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-[var(--title-color)] text-sm block leading-tight">{act.title}</span>
                      <span className="text-[11px] font-medium text-[var(--description-color)] block mt-1 leading-normal" title={act.description}>{act.description}</span>
                      <span className="text-[10px] font-semibold text-[var(--date-color)] mt-1.5 block">{formatActivityDate(act.date)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Statistics Strip */}
      <div className="glass-panel p-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-center border border-[var(--border-color)] my-4">
        <div>
          <span className="text-[10px] uppercase font-bold text-[var(--text-secondary)] tracking-wider block">Total Squads</span>
          <span className="text-lg font-extrabold text-[var(--title-color)] mt-1 block">{globalStats.groups}</span>
        </div>
        <div className="border-l border-[var(--border-color)]">
          <span className="text-[10px] uppercase font-bold text-[var(--text-secondary)] tracking-wider block">Total Expenses</span>
          <span className="text-lg font-extrabold text-[var(--title-color)] mt-1 block">{globalStats.expenses}</span>
        </div>
        <div className="border-t pt-4 border-[var(--border-color)] md:border-t-0 md:pt-0 md:border-l">
          <span className="text-[10px] uppercase font-bold text-[var(--text-secondary)] tracking-wider block">Total Members</span>
          <span className="text-lg font-extrabold text-[var(--title-color)] mt-1 block">{globalStats.members}</span>
        </div>
        <div className="border-t pt-4 border-[var(--border-color)] md:border-t-0 md:pt-0 border-l">
          <span className="text-[10px] uppercase font-bold text-[var(--text-secondary)] tracking-wider block">Settlements</span>
          <span className="text-lg font-extrabold text-[var(--brand-success)] mt-1 block">{globalStats.settlements}</span>
        </div>
      </div>

      {/* Active Groups Log */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h4 className="font-bold text-lg text-[var(--title-color)]">Active Groups</h4>
          <button
            onClick={() => setIsModalOpen(true)}
            className="text-sm font-semibold text-[var(--brand-accent)] flex items-center gap-1.5 hover:underline"
          >
            <i className="fa-solid fa-plus-circle"></i> New Group
          </button>
        </div>

        {loading ? (
          <div className="glass-panel p-8 text-center text-[var(--text-secondary)]">
            <i className="fa-solid fa-spinner fa-spin text-2xl mb-2 text-[var(--brand-accent)]"></i>
            <p>Syncing ledger details...</p>
          </div>
        ) : groups.length === 0 ? (
          <div className="glass-panel p-8 text-center text-[var(--text-secondary)] space-y-4">
            <p className="text-sm">You are not in any groups yet.</p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="px-5 py-2.5 rounded-xl grad-accent font-semibold text-xs tracking-wider shadow-lg shadow-brand-accent/20 hover:opacity-95 text-white"
            >
              Launch Your First Group
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groups.map((group) => {
              const icons = { trip: '✈️', home: '🏡', food: '🍔', event: '🎭' };
              const categoryIcon = icons[group.category as keyof typeof icons] || '💰';

              let badgeText = 'Outstanding';
              let badgeClass = 'bg-orange-500/10 text-orange-500 border-orange-500/20';
              
              if (group.progress >= 99.9) {
                badgeText = 'Fully Settled';
                badgeClass = 'bg-[var(--brand-success)]/10 text-[var(--brand-success)] border-[var(--brand-success)]/20';
              } else if (group.hasPendingApproval) {
                badgeText = 'Pending Approval';
                badgeClass = 'bg-[var(--brand-warning)]/10 text-[var(--brand-warning)] border-[var(--brand-warning)]/20';
              } else if (group.userPosition !== 0) {
                badgeText = 'Outstanding';
                badgeClass = 'bg-orange-500/10 text-orange-500 border-orange-500/20';
              } else {
                badgeText = 'Settled';
                badgeClass = 'bg-[var(--border-color)] text-[var(--text-secondary)] border-[var(--border-color)]';
              }

              return (
                <div
                  key={group.id}
                  onClick={() => navigate(`/group/${group.id}`)}
                  className="glass-panel p-5 flex flex-col justify-between h-48 cursor-pointer hover:bg-white/[0.09] transition border border-[var(--border-color)] relative overflow-hidden group"
                >
                  {/* Hover Actions Overlay */}
                  <div className="absolute inset-0 bg-[var(--overlay-bg)] backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-all duration-200 flex items-center justify-center gap-3 z-20">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/group/${group.id}`);
                      }}
                      className="px-3 py-1.5 bg-white/10 hover:bg-brand-accent text-white rounded-lg text-xs font-semibold transition flex items-center gap-1"
                    >
                      <i className="fa-solid fa-eye"></i> View
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/group/${group.id}?modal=expense`);
                      }}
                      className="px-3 py-1.5 bg-white/10 hover:bg-brand-accent text-white rounded-lg text-xs font-semibold transition flex items-center gap-1"
                    >
                      <i className="fa-solid fa-plus"></i> Add Expense
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/group/${group.id}?modal=invite`);
                      }}
                      className="px-3 py-1.5 bg-white/10 hover:bg-brand-accent text-white rounded-lg text-xs font-semibold transition flex items-center gap-1"
                    >
                      <i className="fa-solid fa-user-plus"></i> Invite
                    </button>
                  </div>

                  <div className="flex justify-between items-start">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-xl shadow-md border border-[var(--border-color)]">
                        {categoryIcon}
                      </div>
                      <div>
                        <h5 className="font-bold text-lg text-[var(--title-color)] group-hover:text-brand-accent transition truncate max-w-[150px] md:max-w-[180px]">
                          {group.name}
                        </h5>
                        <p className="text-[11px] font-medium text-[var(--text-secondary)] mt-0.5">{group.memberCount} Active Members</p>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border shadow-sm ${badgeClass}`}
                    >
                      {badgeText}
                    </span>
                  </div>

                  {/* Settlement progress bar */}
                  <div className="space-y-1.5 mt-2">
                    <div className="w-full h-1 bg-[var(--border-color)] rounded-full overflow-hidden">
                      <div
                        className="h-full grad-accent rounded-full transition-all duration-500"
                        style={{ width: `${group.progress}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[10px] text-[var(--text-secondary)] font-semibold">
                      <span>Spent: ₹{group.totalExpenses.toFixed(2)}</span>
                      <span>Settled: ₹{group.totalSettled.toFixed(2)}</span>
                      <span>{group.progress.toFixed(0)}% Settled</span>
                    </div>
                  </div>

                  <div className="flex justify-between items-end pt-3.5 border-t border-[var(--border-color)] mt-auto">
                    <div className="flex flex-col text-[10px] text-[var(--text-secondary)] font-medium gap-0.5">
                      <span>Created {new Date(group.created_at).toLocaleDateString()}</span>
                      {group.lastSettlementDate && (
                        <span className="text-[var(--brand-success)] font-bold">Last Settle: {group.lastSettlementDate}</span>
                      )}
                    </div>
                    <div className="text-right font-sans">
                      <span className="text-[10px] block text-[var(--text-secondary)] uppercase font-bold tracking-wider">
                        {group.userPosition > 0 ? 'You are owed' : group.userPosition < 0 ? 'You owe' : 'Net balance'}
                      </span>
                      <span
                        className={`font-extrabold text-base ${
                          group.userPosition > 0
                            ? 'text-[var(--brand-success)]'
                            : group.userPosition < 0
                            ? 'text-[var(--brand-warning)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                      {group.userPosition !== 0 ? `₹${Math.abs(group.userPosition).toFixed(2)}` : '₹0.00'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--overlay-bg)] backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel p-6 w-full max-w-lg space-y-6 relative border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="text-xl font-bold">Launch New Squad</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-white/60 hover:text-white">
                <i className="fa-solid fa-times text-lg"></i>
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Group Name
                </label>
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="w-full glass-input px-4 py-3 text-sm"
                  placeholder="e.g. EuroTour 2026"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Group Type / Category
                </label>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { key: 'trip', label: '✈️ Trip' },
                    { key: 'home', label: '🏡 Home' },
                    { key: 'food', label: '🍔 Food' },
                    { key: 'event', label: '🎭 Event' },
                  ].map((cat) => (
                    <button
                      key={cat.key}
                      onClick={() => setNewGroupCategory(cat.key)}
                      type="button"
                      className={`p-3 rounded-xl border text-xs font-medium cursor-pointer transition ${
                        newGroupCategory === cat.key
                          ? 'border-brand-accent bg-brand-accent/20 text-white font-semibold shadow-lg shadow-brand-accent/15'
                          : 'border-white/8 bg-white/4 text-white/60 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Add member by Split ID */}
              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Add Members by Split ID
                </label>
                <form onSubmit={handleSearchMember} className="relative">
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    className="w-full glass-input pl-4 pr-12 py-3.5 text-sm"
                    placeholder="Type user Split ID (e.g. SP-839201)"
                  />
                  <button
                    type="submit"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg grad-accent flex items-center justify-center text-xs shadow-md"
                  >
                    <i className="fa-solid fa-plus"></i>
                  </button>
                </form>
                {searchError && <p className="text-xs text-brand-warning mt-1">{searchError}</p>}
              </div>

              {/* Staged list */}
              <div>
                <span className="block text-xs font-semibold text-white/60 mb-3 uppercase tracking-wider">
                  Staged Members ({stagedMembers.length + 1})
                </span>
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
                    <div className="flex items-center gap-3">
                      <img
                        src={profile?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=80&q=80'}
                        className="w-8 h-8 rounded-full object-cover border border-white/10"
                        alt="Creator"
                      />
                      <div>
                        <p className="text-sm font-semibold">{profile?.name} (You)</p>
                        <p className="text-xs text-brand-accent">{profile?.public_user_id}</p>
                      </div>
                    </div>
                  </div>

                  {stagedMembers.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5 transition-all"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={member.avatar_url || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=80&q=80'}
                          className="w-8 h-8 rounded-full object-cover border border-white/10"
                          alt="Member"
                        />
                        <div>
                          <p className="text-sm font-semibold">{member.name}</p>
                          <p className="text-xs text-white/40">{member.public_user_id}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => handleRemoveStaged(member.id)}
                        type="button"
                        className="text-white/40 hover:text-red-400 text-xs px-2"
                      >
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <button
              onClick={handleCreateGroup}
              disabled={creatingGroup || !newGroupName.trim()}
              className="w-full grad-accent py-4 rounded-xl font-semibold shadow-lg shadow-brand-accent/20 hover:opacity-95 transition text-sm mt-4 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {creatingGroup ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin"></i> Initializing Squad...
                </>
              ) : (
                'Initialize Squad'
              )}
            </button>
          </div>
        </div>
      )}
    </Layout>
  );
};
export default Dashboard;
