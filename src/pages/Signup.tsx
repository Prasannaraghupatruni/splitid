import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import supabase from '../lib/supabase';

export const Signup: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password) {
      setError('Please fill in all fields.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Sign up using Supabase Auth
      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name: name.trim(),
          },
        },
      });

      if (signUpError) throw signUpError;

      // Upon success, redirect to dashboard (AuthContext automatically listens and syncs session)
      navigate('/dashboard');
    } catch (err: any) {
      console.error('Signup error:', err);
      setError(err.message || 'Error registering account. Please try again.');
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
          <h2 className="text-2xl font-bold">Create SplitID</h2>
          <p className="text-sm text-white/60">Get your unique identity for seamless splitting.</p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-brand-warning/10 border border-brand-warning/20 text-brand-warning text-xs text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSignUp} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
              Full Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full glass-input px-4 py-3.5 text-sm"
              placeholder="Alex Morgan"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full glass-input px-4 py-3.5 text-sm"
              placeholder="alex@example.com"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full glass-input px-4 py-3.5 text-sm"
              placeholder="Minimum 6 characters"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full grad-accent py-4 rounded-xl font-semibold shadow-lg shadow-brand-accent/20 hover:opacity-95 transition tracking-wide text-sm flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <i className="fa-solid fa-circle-notch fa-spin"></i> Registering...
              </>
            ) : (
              'Register Account'
            )}
          </button>
        </form>

        <div className="text-center space-y-2">
          <p className="text-xs text-white/40">
            Already registered?{' '}
            <Link to="/login" className="text-brand-accent font-medium cursor-pointer hover:underline">
              Log In
            </Link>
          </p>
          <div className="text-[10px] text-white/30 border-t border-white/5 pt-2">
            SplitID will automatically generate your unique ID (e.g. SP-839201) after registration.
          </div>
        </div>
      </div>
    </div>
  );
};
export default Signup;
