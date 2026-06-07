import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import supabase from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Layout } from '../components/Layout';
import { Profile } from '../utils/debtEngine';

interface ExpenseSplitData {
  id: string;
  user_id: string;
  amount: number;
  percentage: number | null;
  profiles: Profile;
}

export const ExpenseDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [expense, setExpense] = useState<any>(null);
  const [splits, setSplits] = useState<ExpenseSplitData[]>([]);
  const [payer, setPayer] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const fetchExpenseDetails = async () => {
    if (!id) return;
    try {
      setLoading(true);

      // Fetch expense row
      const { data: expRow, error: expError } = await supabase
        .from('expenses')
        .select('*')
        .eq('id', id)
        .single();

      if (expError) throw expError;
      setExpense(expRow);

      // Fetch group details (verify group exists)
      const { data: _groupRow, error: groupError } = await supabase
        .from('groups')
        .select('*')
        .eq('id', expRow.group_id)
        .single();
      
      if (groupError) throw groupError;

      // Fetch payer profile
      const { data: payerRow, error: payerError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', expRow.paid_by)
        .single();

      if (payerError) throw payerError;
      setPayer(payerRow as Profile);

      // Fetch splits with profile details
      const { data: splitRows, error: splitsError } = await supabase
        .from('expense_splits')
        .select(`
          id,
          user_id,
          amount,
          percentage,
          profiles:user_id (id, name, email, public_user_id, avatar_url)
        `)
        .eq('expense_id', id);

      if (splitsError) throw splitsError;
      setSplits(splitRows as any[]);

    } catch (err) {
      console.error('Error fetching expense details:', err);
      navigate('/dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExpenseDetails();
  }, [id]);

  const handleDeleteExpense = async () => {
    if (!expense) return;
    const confirmDelete = window.confirm('Are you sure you want to delete this expense? All balances will be updated.');
    if (!confirmDelete) return;

    try {
      setDeleting(true);
      
      // Delete expense. Splits will cascade delete automatically
      const { error } = await supabase
        .from('expenses')
        .delete()
        .eq('id', expense.id);

      if (error) throw error;

      navigate(`/group/${expense.group_id}`);
    } catch (err) {
      console.error('Error deleting expense:', err);
      alert('Error deleting expense.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="glass-panel p-8 text-center text-white/60">
          <i className="fa-solid fa-spinner fa-spin text-2xl mb-2 text-brand-accent"></i>
          <p>Syncing expense breakdown...</p>
        </div>
      </Layout>
    );
  }

  const dateStr = new Date(expense?.created_at).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const isReceiptPdf = expense?.receipt_url?.toLowerCase().endsWith('.pdf') || expense?.receipt_url?.includes('.pdf?');

  return (
    <Layout>
      <div className="max-w-lg mx-auto space-y-6">
        
        {/* Navigation & Controls */}
        <div className="flex justify-between items-center px-1">
          <button
            onClick={() => navigate(`/group/${expense?.group_id}`)}
            className="text-white/60 hover:text-white transition flex items-center gap-1.5 text-sm font-semibold"
          >
            <i className="fa-solid fa-arrow-left"></i> Back to Squad
          </button>
          
          <button
            onClick={handleDeleteExpense}
            disabled={deleting}
            className="text-xs font-semibold text-red-400 hover:text-red-300 hover:underline flex items-center gap-1.5 disabled:opacity-50"
          >
            {deleting ? (
              <i className="fa-solid fa-spinner fa-spin"></i>
            ) : (
              <>
                <i className="fa-solid fa-trash-can"></i> Delete Expense
              </>
            )}
          </button>
        </div>

        {/* Expense Card summary */}
        <div className="glass-panel p-6 space-y-4 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-brand-accent/10 rounded-full blur-2xl pointer-events-none"></div>

          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-full bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-2xl mx-auto mb-2">
              <i className="fa-solid fa-receipt text-blue-500"></i>
            </div>
            <h2 className="text-2xl font-bold text-[var(--title-color)]">{expense?.description}</h2>
            <h3 className="text-3xl font-extrabold text-[var(--brand-accent)]">₹{expense?.amount.toFixed(2)}</h3>
            <p className="text-xs text-[var(--text-secondary)] font-medium">Logged on {dateStr}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-[var(--border-color)] pt-4 text-xs">
            <div>
              <span className="text-[var(--text-secondary)] font-semibold block">Paid By</span>
              <span className="font-bold text-[var(--title-color)]">{payer?.name}</span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] font-semibold block">Split Method</span>
              <span className="font-bold text-[var(--title-color)] capitalize">{expense?.split_type}</span>
            </div>
          </div>
        </div>

        {/* Splits allocation */}
        <div className="glass-panel p-6 space-y-4">
          <h4 className="font-bold text-sm text-[var(--text-secondary)] uppercase tracking-wider border-b border-[var(--border-color)] pb-3">
            Splits Breakdown
          </h4>

          <div className="space-y-3">
            {splits.map((split) => {
              const isPayer = split.user_id === expense?.paid_by;
              return (
                <div key={split.id} className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-[var(--border-light)]">
                  <div className="flex items-center gap-3">
                    <img
                      src={split.profiles?.avatar_url || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=80&q=80'}
                      className="w-8 h-8 rounded-full object-cover border border-[var(--border-light)]"
                      alt={split.profiles?.name}
                    />
                    <div>
                      <p className="text-xs font-bold text-[var(--title-color)]">
                        {split.profiles?.name} {split.user_id === profile?.id && '(You)'}
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)] font-medium">
                        {isPayer ? 'Paid' : 'Involved'}
                        {split.percentage && ` • ${split.percentage}%`}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-[var(--title-color)]">
                    ₹{split.amount.toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Receipt attachment card */}
        {expense?.receipt_url && (
          <div className="glass-panel p-6 space-y-4">
            <h4 className="font-bold text-sm text-[var(--text-secondary)] uppercase tracking-wider border-b border-[var(--border-color)] pb-3">
              Receipt Attachment
            </h4>

            {isReceiptPdf ? (
              <div className="flex flex-col items-center justify-center p-6 border border-white/10 rounded-2xl bg-white/5 space-y-3">
                <i className="fa-solid fa-file-pdf text-red-400 text-4xl"></i>
                <span className="text-xs font-medium">Receipt PDF Document</span>
                <a
                  href={expense.receipt_url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-xl grad-accent font-semibold text-xs tracking-wider shadow-md hover:opacity-95 transition"
                >
                  Download / View PDF
                </a>
              </div>
            ) : (
              <div className="border border-white/10 rounded-2xl overflow-hidden bg-white/5 max-h-80 flex items-center justify-center">
                <img
                  src={expense.receipt_url}
                  className="w-full object-contain max-h-80"
                  alt="Receipt Scan"
                />
              </div>
            )}
          </div>
        )}

      </div>
    </Layout>
  );
};
export default ExpenseDetail;
