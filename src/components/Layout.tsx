import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [theme, setTheme] = useState<'light' | 'dark'>(
    (localStorage.getItem('theme') as 'light' | 'dark') || 'dark'
  );

  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const isActive = (path: string) => {
    return location.pathname === path;
  };

  const activeClass = (path: string) => {
    return isActive(path)
      ? 'bg-[var(--active-nav-bg)] text-[var(--active-nav-text)] border-l-4 border-brand-accent font-semibold'
      : 'text-[var(--inactive-nav-text)] hover:text-[var(--inactive-nav-hover-text)] hover:bg-[var(--inactive-nav-hover-bg)]';
  };

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: 'fa-solid fa-chart-pie' },
    { path: '/profile', label: 'Profile Settings', icon: 'fa-solid fa-user-gear' },
    { path: '/settings', label: 'Settings', icon: 'fa-solid fa-sliders' },
  ];

  const avatarSrc = profile?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80';

  return (
    <div className="min-h-screen antialiased flex flex-col justify-between relative bg-brand-bg text-[var(--text-primary)] font-sans overflow-x-hidden">
      {/* Glow blobs */}
      <div className="fixed top-[-20%] left-[-10%] w-[50vw] h-[50vw] rounded-full bg-brand-accent opacity-10 blur-[120px] pointer-events-none z-0"></div>
      <div className="fixed bottom-[-10%] right-[-10%] w-[40vw] h-[40vw] rounded-full bg-brand-success opacity-5 blur-[100px] pointer-events-none z-0"></div>

      <div className="w-full max-w-md mx-auto px-4 pt-4 pb-24 flex-1 z-10 lg:max-w-7xl lg:grid lg:grid-cols-12 lg:gap-8 lg:pt-8 lg:pb-8">
        
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col justify-between glass-panel p-6 h-[calc(100vh-4rem)] sticky top-8">
          <div>
            <div className="flex items-center justify-between mb-8 px-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl grad-accent flex items-center justify-center shadow-lg shadow-brand-accent/20">
                  <i className="fa-solid fa-layer-group text-lg"></i>
                </div>
                <div>
                  <span className="font-bold text-xl tracking-tight block">Split<span className="text-brand-accent">ID</span></span>
                  <span className="text-xs text-white/40 block -mt-1">Premium Split</span>
                </div>
              </div>
              <button
                onClick={toggleTheme}
                className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition"
                title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              >
                <i className={`fa-solid ${theme === 'light' ? 'fa-moon text-xs' : 'fa-sun text-xs'}`}></i>
              </button>
            </div>

            <nav className="space-y-2">
              {navItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition ${activeClass(item.path)}`}
                >
                  <i className={`${item.icon} w-5 text-lg`}></i>
                  <span className="font-medium text-sm">{item.label}</span>
                </Link>
              ))}
            </nav>
          </div>

          <div className="border-t border-white/10 pt-4 flex flex-col gap-3">
            <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/profile')}>
              <img
                src={avatarSrc}
                alt="Avatar"
                className="w-10 h-10 rounded-full object-cover border border-white/20"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{profile?.name || 'Loading...'}</p>
                <p className="text-xs text-white/40 truncate">{profile?.public_user_id || 'SP-......'}</p>
              </div>
              <i className="fa-solid fa-chevron-right text-xs text-white/30"></i>
            </div>
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-4 px-4 py-2.5 rounded-xl transition text-red-400 hover:bg-red-500/10"
            >
              <i className="fa-solid fa-sign-out-alt w-5 text-lg"></i>
              <span className="font-medium text-sm">Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="lg:col-span-9 space-y-6">
          {/* Mobile Header */}
          <header className="flex items-center justify-between mb-6 lg:hidden">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl grad-accent flex items-center justify-center">
                <i className="fa-solid fa-layer-group text-sm"></i>
              </div>
              <span className="font-bold text-lg tracking-tight">Split<span className="text-brand-accent">ID</span></span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                onClick={toggleTheme}
                className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition"
                title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              >
                <i className={`fa-solid ${theme === 'light' ? 'fa-moon text-xs' : 'fa-sun text-xs'}`}></i>
              </button>
              <button
                onClick={() => navigate('/profile')}
                className="w-9 h-9 rounded-full overflow-hidden border border-white/20"
              >
                <img
                  src={avatarSrc}
                  alt="Profile"
                  className="w-full h-full object-cover"
                />
              </button>
            </div>
          </header>

          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <div className="fixed bottom-4 left-4 right-4 h-16 glass-panel-bright z-40 flex items-center justify-around px-2 shadow-2xl lg:hidden">
        <Link
          to="/dashboard"
          className={`flex flex-col items-center justify-center w-12 h-12 rounded-xl transition ${
            isActive('/dashboard') ? 'text-brand-accent' : 'text-white/50'
          }`}
        >
          <i className="fa-solid fa-chart-pie text-lg"></i>
        </Link>
        
        {/* Profile */}
        <Link
          to="/profile"
          className={`flex flex-col items-center justify-center w-12 h-12 rounded-xl transition ${
            isActive('/profile') ? 'text-brand-accent' : 'text-white/50'
          }`}
        >
          <i className="fa-solid fa-user-gear text-lg"></i>
        </Link>

        {/* Settings */}
        <Link
          to="/settings"
          className={`flex flex-col items-center justify-center w-12 h-12 rounded-xl transition ${
            isActive('/settings') ? 'text-brand-accent' : 'text-white/50'
          }`}
        >
          <i className="fa-solid fa-sliders text-lg"></i>
        </Link>
      </div>
    </div>
  );
};
