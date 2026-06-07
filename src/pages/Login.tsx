import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import supabase from '../lib/supabase';

export const Login: React.FC = () => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const navigate = useNavigate();

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier || !password) {
      setError('Please fill in all fields.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      let email = identifier.trim();

      // Resolve public Split ID if it doesn't look like an email
      if (!email.includes('@')) {
        let cleanId = email.toUpperCase();
        if (!cleanId.startsWith('SP-')) {
          cleanId = `SP-${cleanId}`;
        }

        const { data, error: profileError } = await supabase
          .from('profiles')
          .select('email')
          .eq('public_user_id', cleanId)
          .maybeSingle();

        if (profileError || !data) {
          throw new Error(`Could not find an account linked to Split ID: ${cleanId}`);
        }
        email = data.email;
      }

      // Sign in
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) throw signInError;

      navigate('/dashboard');
    } catch (err: any) {
      console.error('Login error:', err);
      setError(err.message || 'Failed to sign in. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!identifier || !identifier.includes('@')) {
      setError('Please enter your email address in the Split ID or Email field to reset your password.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(identifier, {
        redirectTo: `${window.location.origin}/profile`,
      });

      if (resetError) throw resetError;
      setResetSent(true);
    } catch (err: any) {
      console.error('Password reset error:', err);
      setError(err.message || 'Error sending password reset email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen antialiased flex flex-col justify-center items-center relative bg-brand-bg text-white font-sans p-4">
      {/* Background glow blobs */}
      <div className="fixed top-[-20%] left-[-10%] w-[50vw] h-[50vw] rounded-full bg-brand-accent opacity-10 blur-[120px] pointer-events-none z-0"></div>
      <div className="fixed bottom-[-10%] right-[-10%] w-[40vw] h-[40vw] rounded-full bg-brand-success opacity-5 blur-[100px] pointer-events-none z-0"></div>

      <div className="w-full max-w-sm glass-panel p-8 space-y-6 z-10 relative">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl grad-accent flex items-center justify-center mx-auto mb-4 shadow-lg shadow-brand-accent/20">
            <i className="fa-solid fa-shield-halved text-2xl"></i>
          </div>
          <h2 className="text-2xl font-bold">Welcome Back</h2>
          <p className="text-sm text-white/60">Enter your credentials to access SplitID</p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-brand-warning/10 border border-brand-warning/20 text-brand-warning text-xs text-center">
            {error}
          </div>
        )}

        {resetSent && (
          <div className="p-3.5 rounded-xl bg-brand-success/10 border border-brand-success/20 text-brand-success text-xs text-center">
            Password reset link has been sent to your email.
          </div>
        )}

        <form onSubmit={handleSignIn} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
              Split ID or Email
            </label>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full glass-input px-4 py-3.5 text-sm"
              placeholder="SP-XXXXXX or alex@example.com"
            />
          </div>
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="block text-xs font-semibold text-white/60 uppercase tracking-wider">
                Password
              </label>
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-xs text-brand-accent hover:underline"
              >
                Forgot?
              </button>
            </div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full glass-input px-4 py-3.5 text-sm"
              placeholder="••••••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full grad-accent py-4 rounded-xl font-semibold shadow-lg shadow-brand-accent/20 hover:opacity-95 transition tracking-wide text-sm flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <i className="fa-solid fa-circle-notch fa-spin"></i> Loading...
              </>
            ) : (
              'Secure Sign In'
            )}
          </button>
        </form>

        <p className="text-center text-xs text-white/40">
          Don't have an account?{' '}
          <Link to="/signup" className="text-brand-accent font-medium cursor-pointer hover:underline">
            Create Account
          </Link>
        </p>
      </div>
    </div>
  );
};
export default Login;
