import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import supabase from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Layout } from '../components/Layout';

export const SettingsPage: React.FC = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [inviteCode, setInviteCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [pushNotif, setPushNotif] = useState(true);
  const [biometric, setBiometric] = useState(true);

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!inviteCode.trim() || !profile) {
      setError('Please enter a valid invite code.');
      return;
    }

    try {
      setJoining(true);

      // 1. Find the group by invite code
      const { data: group, error: groupError } = await supabase
        .from('groups')
        .select('*')
        .eq('invite_code', inviteCode.trim())
        .maybeSingle();

      if (groupError) throw groupError;

      if (!group) {
        setError('No group found matching this invite code.');
        return;
      }

      // 2. Check if already a member
      const { data: membership, error: membershipError } = await supabase
        .from('group_members')
        .select('*')
        .eq('group_id', group.id)
        .eq('user_id', profile.id)
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (membership) {
        setSuccess('You are already a member of this group. Redirecting...');
        setTimeout(() => navigate(`/group/${group.id}`), 1500);
        return;
      }

      // 3. Join the group
      const { error: joinError } = await supabase
        .from('group_members')
        .insert({
          group_id: group.id,
          user_id: profile.id,
        });

      if (joinError) throw joinError;

      setSuccess(`Joined group "${group.name}" successfully! Redirecting...`);
      setInviteCode('');
      setTimeout(() => navigate(`/group/${group.id}`), 1500);
    } catch (err: any) {
      console.error('Error joining group:', err);
      setError(err.message || 'Error joining group.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-lg mx-auto space-y-6">
        
        {/* Join Group via Link/Code Card */}
        <div className="glass-panel p-6 space-y-4">
          <div>
            <h3 className="text-lg font-bold">Join via Invite Code</h3>
            <p className="text-xs text-white/40">Enter a group's unique invite code to join immediately</p>
          </div>

          {error && (
            <div className="p-3 bg-brand-warning/10 border border-brand-warning/20 text-brand-warning text-xs rounded-xl">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3 bg-brand-success/10 border border-brand-success/20 text-brand-success text-xs rounded-xl">
              {success}
            </div>
          )}

          <form onSubmit={handleJoinGroup} className="flex gap-2">
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              className="flex-1 glass-input px-4 py-2.5 text-sm uppercase"
              placeholder="e.g. inv_ab12cde"
              disabled={joining}
            />
            <button
              type="submit"
              disabled={joining || !inviteCode.trim()}
              className="px-5 py-2.5 rounded-xl grad-accent font-semibold text-xs tracking-wider shadow-lg shadow-brand-accent/20 hover:opacity-95 transition disabled:opacity-50"
            >
              {joining ? <i className="fa-solid fa-spinner fa-spin"></i> : 'Join Squad'}
            </button>
          </form>
        </div>

        {/* Configurations list */}
        <div className="glass-panel p-6 space-y-4">
          <h3 className="text-lg font-bold border-b border-white/10 pb-3">Security & Notifications</h3>

          <div className="space-y-4 text-sm font-medium">
            <div className="flex items-center justify-between py-1">
              <div className="flex items-center gap-3">
                <i className="fa-solid fa-bell text-white/40 w-5"></i>
                <span>Push Notifications</span>
              </div>
              <button
                type="button"
                onClick={() => setPushNotif(!pushNotif)}
                className={`w-10 h-6 rounded-full relative transition duration-300 ${
                  pushNotif ? 'bg-brand-accent' : 'bg-white/10'
                }`}
              >
                <span
                  className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 ${
                    pushNotif ? 'right-1' : 'left-1'
                  }`}
                ></span>
              </button>
            </div>

            <div className="flex items-center justify-between py-1">
              <div className="flex items-center gap-3">
                <i className="fa-solid fa-shield-halved text-white/40 w-5"></i>
                <span>Biometric / FaceID Logins</span>
              </div>
              <button
                type="button"
                onClick={() => setBiometric(!biometric)}
                className={`w-10 h-6 rounded-full relative transition duration-300 ${
                  biometric ? 'bg-brand-accent' : 'bg-white/10'
                }`}
              >
                <span
                  className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 ${
                    biometric ? 'right-1' : 'left-1'
                  }`}
                ></span>
              </button>
            </div>
          </div>
        </div>

        {/* About App Info */}
        <div className="glass-panel p-6 space-y-3 text-center relative overflow-hidden">
          <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">SplitID Client</p>
          <p className="text-sm font-medium text-white/80">Version 1.0.0 (Premium Tier)</p>
          <p className="text-xs text-white/30 px-6">
            SplitID is designed with a premium, responsive glassmorphism aesthetic built on React, Vite, TailwindCSS, and Supabase security.
          </p>
          <div className="text-[10px] text-brand-accent/50 pt-2 border-t border-white/5 font-semibold uppercase tracking-widest">
            © 2026 SplitID Labs. All Rights Reserved.
          </div>
        </div>

      </div>
    </Layout>
  );
};
export default SettingsPage;
