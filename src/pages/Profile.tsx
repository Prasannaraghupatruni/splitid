import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Layout } from '../components/Layout';
import supabase from '../lib/supabase';

export const ProfilePage: React.FC = () => {
  const { profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.name || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || '');
  const [uploading, setUploading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync state if profile loads later
  React.useEffect(() => {
    if (profile) {
      setName(profile.name);
      setAvatarUrl(profile.avatar_url || '');
    }
  }, [profile]);

  const handleCopyId = () => {
    if (!profile?.public_user_id) return;
    navigator.clipboard.writeText(profile.public_user_id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSuccess(false);
    if (!e.target.files || e.target.files.length === 0 || !profile) return;

    const file = e.target.files[0];
    const fileExt = file.name.split('.').pop()?.toLowerCase();
    const allowed = ['jpg', 'jpeg', 'png'];

    if (!fileExt || !allowed.includes(fileExt)) {
      setError('Only JPG and PNG images are allowed.');
      return;
    }

    try {
      setUploading(true);
      const filePath = `avatars/${profile.id}-${Date.now()}.${fileExt}`;

      // Upload profile image to 'receipts' bucket (since it's preconfigured, we can store it in 'receipts/avatars' folder)
      const { error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true,
        });

      if (uploadError) throw uploadError;

      // Get public url
      const { data } = supabase.storage.from('receipts').getPublicUrl(filePath);
      setAvatarUrl(data.publicUrl);

      // Save immediately to DB
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: data.publicUrl })
        .eq('id', profile.id);

      if (updateError) throw updateError;
      
      await refreshProfile();
      setSuccess(true);
    } catch (err: any) {
      console.error('Avatar upload error:', err);
      setError(err.message || 'Error uploading profile picture.');
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    try {
      setUpdating(true);
      setError(null);
      setSuccess(false);

      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          name: name.trim(),
          avatar_url: avatarUrl || null,
        })
        .eq('id', profile.id);

      if (updateError) throw updateError;

      await refreshProfile();
      setSuccess(true);
    } catch (err: any) {
      console.error('Profile update error:', err);
      setError(err.message || 'Error updating profile.');
    } finally {
      setUpdating(false);
    }
  };

  const currentAvatar = avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80';

  return (
    <Layout>
      <div className="max-w-lg mx-auto space-y-6">
        
        {/* Profile Card Header */}
        <div className="glass-panel p-6 text-center space-y-3 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-brand-accent/15 rounded-full blur-2xl pointer-events-none"></div>
          
          <div className="relative w-24 h-24 mx-auto group">
            <img
              src={currentAvatar}
              className="w-full h-full rounded-full object-cover border-2 border-brand-accent/40"
              alt="Avatar preview"
            />
            <label className="absolute inset-0 bg-black/60 rounded-full flex flex-col items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition duration-300">
              <i className="fa-solid fa-camera text-sm text-white mb-1"></i>
              <span className="text-[10px] text-white font-bold uppercase">Change</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <h3 className="text-xl font-bold">{profile?.name}</h3>
            
            {/* SplitID Copy Wrapper */}
            <div className="flex items-center justify-center gap-1.5 mt-1">
              <span className="text-xs text-brand-accent font-semibold tracking-wide">
                {profile?.public_user_id}
              </span>
              <button
                onClick={handleCopyId}
                className="text-white/40 hover:text-white transition p-1 rounded hover:bg-white/5"
                title="Copy Split ID"
              >
                {copied ? (
                  <i className="fa-solid fa-check text-brand-success text-[10px]"></i>
                ) : (
                  <i className="fa-solid fa-copy text-[10px]"></i>
                )}
              </button>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-white/60">
            <i className="fa-solid fa-circle text-[6px] text-brand-success animate-pulse"></i> Verification Tier Premium
          </div>
        </div>

        {/* Edit profile form */}
        <div className="glass-panel p-6 space-y-6">
          <h4 className="font-bold text-base border-b border-white/10 pb-3">Edit Credentials</h4>

          {error && (
            <div className="p-3.5 rounded-xl bg-brand-warning/10 border border-brand-warning/20 text-brand-warning text-xs text-center">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3.5 rounded-xl bg-brand-success/10 border border-brand-success/20 text-brand-success text-xs text-center">
              Profile updated successfully!
            </div>
          )}

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full glass-input px-4 py-3 text-sm font-medium"
                placeholder="Alex Morgan"
              />
            </div>
            
            <div>
              <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                Email Address (ReadOnly)
              </label>
              <input
                type="email"
                value={profile?.email || ''}
                readOnly
                className="w-full glass-input px-4 py-3 text-sm text-white/40 cursor-not-allowed bg-white/[0.01]"
              />
            </div>

            <button
              type="submit"
              disabled={updating || uploading}
              className="w-full grad-accent py-3.5 rounded-xl font-semibold shadow-lg shadow-brand-accent/20 hover:opacity-95 transition text-sm flex items-center justify-center gap-2"
            >
              {updating ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin"></i> Saving changes...
                </>
              ) : (
                'Save Changes'
              )}
            </button>
          </form>
        </div>

        {/* Profile mock links */}
        <div className="glass-panel p-4 divide-y divide-white/5">
          <div className="flex items-center justify-between py-3 cursor-pointer hover:bg-white/5 px-2 rounded-xl transition">
            <div className="flex items-center gap-3">
              <i className="fa-solid fa-wallet text-white/40 w-5"></i>
              <span className="text-sm font-medium">Linked Bank Accounts</span>
            </div>
            <span className="text-xs text-white/40">Chase •••• 9012 <i className="fa-solid fa-chevron-right ml-1"></i></span>
          </div>
          <div className="flex items-center justify-between py-3 cursor-pointer hover:bg-white/5 px-2 rounded-xl transition">
            <div className="flex items-center gap-3">
              <i className="fa-solid fa-bell text-white/40 w-5"></i>
              <span className="text-sm font-medium">Smart Push Notifications</span>
            </div>
            <div className="w-8 h-4 rounded-full bg-brand-accent relative cursor-pointer">
              <span className="absolute right-0.5 top-0.5 w-3 h-3 bg-white rounded-full"></span>
            </div>
          </div>
        </div>

      </div>
    </Layout>
  );
};
export default ProfilePage;
