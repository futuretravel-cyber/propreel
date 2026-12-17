import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Video, FolderOpen, Zap, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAccessAgency } from '../../lib/bundles';

export default function MobileNav() {
  const { user } = useAuth();
  const showAgency = canAccessAgency(user);

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-ink-900/95 backdrop-blur-xl border-t border-white/5">
      <div className="flex items-center py-2 px-1">
        <NavLink
          to="/dashboard"
          aria-label="Dashboard"
          className={({ isActive }) =>
            `flex-1 min-w-0 flex flex-col items-center gap-1 px-1 py-2 rounded-xl transition ${isActive ? 'text-purple-400' : 'text-ink-500'}`
          }
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="text-[10px] font-medium max-w-full truncate">Dashboard</span>
        </NavLink>

        <NavLink
          to="/dashboard/video"
          aria-label="Create"
          className={({ isActive }) =>
            `flex-1 min-w-0 flex flex-col items-center gap-1 px-1 py-2 rounded-xl transition ${isActive ? 'text-purple-400' : 'text-ink-500'}`
          }
        >
          <Video className="w-5 h-5" />
          <span className="text-[10px] font-medium max-w-full truncate">Create</span>
        </NavLink>

        <NavLink
          to="/dashboard/projects"
          aria-label="Projects"
          className={({ isActive }) =>
            `flex-1 min-w-0 flex flex-col items-center gap-1 px-1 py-2 rounded-xl transition ${isActive ? 'text-purple-400' : 'text-ink-500'}`
          }
        >
          <FolderOpen className="w-5 h-5" />
          <span className="text-[10px] font-medium max-w-full truncate">Projects</span>
        </NavLink>

        <NavLink
          to="/dashboard/credits"
          aria-label="Credits"
          className={({ isActive }) =>
            `flex-1 min-w-0 flex flex-col items-center gap-1 px-1 py-2 rounded-xl transition ${isActive ? 'text-purple-400' : 'text-ink-500'}`
          }
        >
          <Zap className="w-5 h-5" />
          <span className="text-[10px] font-medium max-w-full truncate">⚡ Credits</span>
        </NavLink>

        {showAgency && (
          <NavLink
            to="/dashboard/agency"
            aria-label="Agency"
            className={({ isActive }) =>
              `flex-1 min-w-0 flex flex-col items-center gap-1 px-1 py-2 rounded-xl transition ${isActive ? 'text-purple-400' : 'text-ink-500'}`
            }
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-medium max-w-full truncate">Agency</span>
          </NavLink>
        )}

        {/* Settings/Profile is always present — agency owners need it too
            (the Agency item below is in addition to it, never a replacement). */}
        <NavLink
            to="/dashboard/settings"
            aria-label="Profile"
            className={({ isActive }) =>
              `flex-1 min-w-0 flex flex-col items-center gap-1 px-1 py-2 rounded-xl transition ${isActive ? 'text-purple-400' : 'text-ink-500'}`
            }
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-medium max-w-full truncate">Profile</span>
          </NavLink>
      </div>
    </nav>
  );
}
