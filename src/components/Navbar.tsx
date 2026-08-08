import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { 
  Building2, 
  LogOut, 
  Sparkles, 
  FileSpreadsheet,
  CheckCircle2,
  Pencil,
  Check,
  X
} from 'lucide-react';

interface NavbarProps {
  user: User | null;
  needsAuth: boolean;
  onLogin: () => void;
  onLogout: () => void;
  isLoggingIn: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  needsAuth,
  onLogin,
  onLogout,
  isLoggingIn,
}) => {
  // Editable company name state
  const [companyName, setCompanyName] = useState(() => {
    return localStorage.getItem('ap_company_name') || 'Apex Hardware';
  });
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(companyName);

  const handleStartEdit = () => {
    setTempName(companyName);
    setIsEditingName(true);
  };

  const handleSaveName = () => {
    const trimmed = tempName.trim() || 'Apex Hardware';
    setCompanyName(trimmed);
    localStorage.setItem('ap_company_name', trimmed);
    setIsEditingName(false);
  };

  const handleCancelEdit = () => {
    setTempName(companyName);
    setIsEditingName(false);
  };

  return (
    <header className="bg-white border-b border-slate-200 text-slate-800 sticky top-0 z-30 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Logo & Brand */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold shadow-xs shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              {isEditingName ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={tempName}
                    onChange={(e) => setTempName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveName();
                      if (e.key === 'Escape') handleCancelEdit();
                    }}
                    autoFocus
                    className="font-bold text-base text-slate-900 border border-blue-400 rounded-md px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                    title="Save name"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="p-1 text-slate-400 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                    title="Cancel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 group">
                  <h1 
                    onClick={handleStartEdit}
                    className="font-bold text-lg text-slate-900 tracking-tight cursor-pointer hover:text-blue-600 transition-colors flex items-center gap-1.5"
                    title="Click to edit company name"
                  >
                    <span>{companyName}</span>
                    <Pencil className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 opacity-60 group-hover:opacity-100 transition-all" />
                  </h1>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                    AP 3-Way Match
                  </span>
                </div>
              )}
            </div>
            <p className="text-xs text-slate-500 hidden sm:block">Automated Accounts Payable Verification Platform</p>
          </div>
        </div>

        {/* Right Actions & User Info */}
        <div className="flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-3 bg-slate-50 pl-3 pr-1.5 py-1 rounded-lg border border-slate-200">
              <div className="flex flex-col text-right">
                <span className="text-xs font-semibold text-slate-800 truncate max-w-[130px]">
                  {user.displayName || user.email}
                </span>
                <span className="text-[10px] text-emerald-600 font-medium flex items-center justify-end gap-1">
                  <CheckCircle2 className="w-2.5 h-2.5" /> Workspace Ready
                </span>
              </div>
              {user.photoURL ? (
                <img src={user.photoURL} alt="User avatar" className="w-7 h-7 rounded-full border border-slate-300" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-blue-600 text-white font-semibold text-xs flex items-center justify-center">
                  {(user.email || 'A')[0].toUpperCase()}
                </div>
              )}
              <button
                onClick={onLogout}
                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={onLogin}
              disabled={isLoggingIn}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 shadow-2xs hover:shadow-xs transition-all disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{isLoggingIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

