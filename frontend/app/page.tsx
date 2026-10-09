"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, ResponsiveContainer } from "recharts";
import {
  LayoutDashboard,
  Compass,
  Briefcase,
  CalendarDays,
  Users,
  Map,
  ShieldCheck,
  User,
  ShieldAlert,
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronRight,
  ExternalLink,
  Target,
  ArrowRight,
  X,
  FileText,
  Filter,
  Trash2,
  ToggleRight,
  Plus,
  Clock,
  MapPin,
  Zap,
  Loader2,
  RefreshCw
} from "lucide-react";
import { api } from "../lib/api";

// ─── Types matching backend response ─────────────────────────────────────────

interface OppUI {
  id: string;
  title: string;
  organizer: string;
  matchScore: number;
  trustScore: number;
  eligibility: string;
  cost: string;
  format: string;
  deadline: string;
  sustainability: string;
  teamSize: string;
  lastVerified: string;
  sources: number;
  whyThis: string[];
  whyNot: string[];
  skillGaps: string[];
  matchBreakdown?: Record<string, number>;
  sourceUrl?: string;
  applicationUrl?: string;
}

// Map backend recommendation → UI shape
function mapRec(rec: any): OppUI {
  const opp = rec.opportunity || rec;
  const gap = rec.skill_gap || {};
  return {
    id: opp.id || "unknown",
    title: opp.title || "Untitled",
    organizer: opp.organizer || "Unknown Organizer",
    matchScore: Math.round(rec.overall_score ?? opp.matchScore ?? 0),
    trustScore: Math.round(rec.trust_score ?? opp.trustScore ?? 0),
    eligibility: formatEligibility(rec.eligibility_status),
    cost: opp.cost || "Free",
    format: opp.format || opp.mode || "Online",
    deadline: opp.application_deadline || opp.deadline || "TBA",
    sustainability: (opp.sustainability_tags || []).join(", ") || "None",
    teamSize: formatTeamSize(opp.team_size_min, opp.team_size_max),
    lastVerified: opp.last_verified_at ? formatRelTime(opp.last_verified_at) : "Recently",
    sources: opp.sources_count || 1,
    whyThis: rec.why_this || [],
    whyNot: rec.why_not || [],
    skillGaps: gap.missing_skills || [],
    matchBreakdown: rec.match_breakdown || {},
    sourceUrl: opp.source_url || '',
    applicationUrl: opp.application_url || '',
  };
}

function formatEligibility(status?: string): string {
  if (!status) return "Unknown";
  const map: Record<string, string> = {
    eligible: "Eligible",
    ineligible: "Not Eligible",
    unknown: "Unknown",
    needs_review: "Needs Review",
  };
  return map[status] || "Unknown";
}

function formatTeamSize(min?: number | null, max?: number | null): string {
  if (!min && !max) return "Individual / Team";
  if (min && max) return `${min}-${max} Members`;
  if (min) return `Min ${min} Members`;
  return `Max ${max} Members`;
}

function formatRelTime(isoStr: string): string {
  try {
    const diff = Date.now() - new Date(isoStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins} mins ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} hours ago`;
    return `${Math.floor(hrs / 24)} days ago`;
  } catch {
    return "Recently";
  }
}

export default function DishaPrototype() {
  const [activeTab, setActiveTab] = useState("Landing");
  const [selectedView, setSelectedView] = useState("Main");
  const [onboardingStep, setOnboardingStep] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState<"none" | "trust" | "roadmap" | "evidence">("none");
  const [authMode, setAuthMode] = useState("login");
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  // ── Auth state ──────────────────────────────────────────────────────────
  const [userName, setUserName] = useState("Piyush Shukla");
  const [userInitials, setUserInitials] = useState("PS");

  // ── Onboarding preferences ─────────────────────────────────────────────
  const [selectedSkills, setSelectedSkills] = useState<string[]>(['Python', 'Java', 'Machine Learning']);
  const [prefFormat, setPrefFormat] = useState<string[]>(['Remote']);
  const [prefType, setPrefType] = useState<string[]>(['Hackathons']);
  const [prefAvailability, setPrefAvailability] = useState<string>('Weekends');
  const [prefFree, setPrefFree] = useState<boolean>(true);
  const [prefSustainable, setPrefSustainable] = useState<boolean>(true);

  // ── Live data from backend ─────────────────────────────────────────────
  const [opportunities, setOpportunities] = useState<OppUI[]>([]);
  const [selectedOpp, setSelectedOpp] = useState<OppUI | null>(null);
  const [isLoadingOpps, setIsLoadingOpps] = useState(false);
  const [oppsError, setOppsError] = useState<string | null>(null);

  // Trust breakdown for selected opportunity
  const [trustBreakdown, setTrustBreakdown] = useState<Record<string, number>>({});
  const [evidence, setEvidence] = useState<any[]>([]);

  // Roadmap steps for selected opportunity
  const [roadmapSteps, setRoadmapSteps] = useState<any[]>([]);
  const [isLoadingRoadmap, setIsLoadingRoadmap] = useState(false);

  // Dashboard stats (derived from opportunities)
  const [dashStats, setDashStats] = useState({
    openCount: 0, strongMatches: 0, beginnerFriendly: 0, sustainability: 0
  });

  // ── Saved Opportunities ────────────────────────────────────────────────
  const [savedOppIds, setSavedOppIds] = useState<Set<string>>(new Set());
  const [savedOpps, setSavedOpps] = useState<OppUI[]>([]);
  const [myOppsTab, setMyOppsTab] = useState<'saved' | 'applied' | 'completed'>('saved');

  // ── Search & Filters ───────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [filteredOpps, setFilteredOpps] = useState<OppUI[]>([]);

  // ── Team Finder ────────────────────────────────────────────────────────
  const [teamCandidates, setTeamCandidates] = useState<any[]>([]);
  const [isLoadingTeam, setIsLoadingTeam] = useState(false);
  const [invitedUsers, setInvitedUsers] = useState<Set<string>>(new Set());

  // ── Planner ────────────────────────────────────────────────────────────
  const [plannerEvents, setPlannerEvents] = useState<any[]>([]);
  const [plannerConflicts, setPlannerConflicts] = useState<any[]>([]);

  // ── Notifications ──────────────────────────────────────────────────────
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // ── Toast / feedback ───────────────────────────────────────────────────
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000); };

  // ── Fetch recommendations from backend ────────────────────────────────
  const fetchRecommendations = useCallback(async () => {
    setIsLoadingOpps(true);
    setOppsError(null);
    try {
      const res = await api.recommendations.generate({ limit: 20 });
      if (res.success && res.data) {
        const items = (res.data as any).items || [];
        const mapped = items.map(mapRec);
        setOpportunities(mapped);
        // Set first as selected for detail view
        if (mapped.length > 0 && !selectedOpp) setSelectedOpp(mapped[0]);
        // Compute dashboard stats
        setDashStats({
          openCount: mapped.length,
          strongMatches: mapped.filter((o: OppUI) => o.matchScore >= 80).length,
          beginnerFriendly: mapped.filter((o: OppUI) => o.skillGaps.length === 0).length,
          sustainability: mapped.filter((o: OppUI) => o.sustainability !== "None").length,
        });
      } else {
        setOppsError(res.error?.message || "Failed to load opportunities");
      }
    } catch (e: any) {
      setOppsError("Cannot reach backend at localhost:8000. Make sure it is running.");
    } finally {
      setIsLoadingOpps(false);
    }
  }, []);

  // ── Fetch trust breakdown for an opportunity ───────────────────────────
  const fetchTrust = useCallback(async (oppId: string) => {
    try {
      const res = await api.opportunities.trust(oppId);
      if (res.success && res.data) {
        const d = res.data as any;
        setTrustBreakdown(d.breakdown || {});
        setEvidence(d.evidence || []);
      }
    } catch {/* silent */ }
  }, []);

  // ── Fetch roadmap for selected opportunity ─────────────────────────────
  const fetchRoadmap = useCallback(async (oppId: string) => {
    setIsLoadingRoadmap(true);
    try {
      const res = await api.roadmap.generate(oppId);
      if (res.success && res.data) {
        const d = res.data as any;
        setRoadmapSteps(d.steps || []);
      }
    } catch {/* silent */ } finally {
      setIsLoadingRoadmap(false);
    }
  }, []);

  // ── Save Profile to Backend ────────────────────────────────────────────
  const handleSaveProfile = useCallback(async () => {
    try {
      await api.profile.update({
        display_name: userName,
        skills: selectedSkills.map(s => ({ name: s, level: 'intermediate', category: 'general' })),
        preferred_format: prefFormat[0] || 'remote',
        budget: prefFree ? 'free' : 'any',
        availability: prefAvailability,
        sustainability_interest: prefSustainable,
        interests: prefType
      });
      // Refresh recommendations based on the new profile
      await fetchRecommendations();
    } catch (e) {
      console.error("Failed to save profile", e);
    }
  }, [userName, selectedSkills, prefFormat, prefFree, prefAvailability, prefSustainable, prefType, fetchRecommendations]);

  // ── Fetch on mount when entering Dashboard/Explore ────────────────────
  useEffect(() => {
    if (["Dashboard", "Explore", "My Opportunities"].includes(activeTab) && opportunities.length === 0) {
      fetchRecommendations();
    }
  }, [activeTab, fetchRecommendations]);

  // ── Compute filtered opps whenever search/filter/opps change ──────────
  useEffect(() => {
    let result = [...opportunities];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(o =>
        o.title.toLowerCase().includes(q) ||
        o.organizer.toLowerCase().includes(q) ||
        o.format.toLowerCase().includes(q)
      );
    }
    if (activeFilters.length > 0) {
      result = result.filter(o => {
        return activeFilters.every(f => {
          const fl = f.toLowerCase();
          if (fl === 'free') return o.cost.toLowerCase() === 'free';
          if (fl === 'remote') return o.format.toLowerCase().includes('remote') || o.format.toLowerCase().includes('online');
          if (fl === 'beginner friendly') return o.skillGaps.length === 0;
          if (fl.startsWith('sdg')) return o.sustainability !== 'None';
          return o.title.toLowerCase().includes(fl) || o.format.toLowerCase().includes(fl);
        });
      });
    }
    setFilteredOpps(result);
  }, [opportunities, searchQuery, activeFilters]);

  // ── Save / Unsave opportunity ──────────────────────────────────────────
  const handleSaveOpp = useCallback(async (opp: OppUI) => {
    try {
      if (savedOppIds.has(opp.id)) {
        await api.saved.unsave(opp.id);
        setSavedOppIds(prev => { const n = new Set(prev); n.delete(opp.id); return n; });
        setSavedOpps(prev => prev.filter(o => o.id !== opp.id));
        showToast(`Removed "${opp.title}" from saved`);
      } else {
        await api.saved.save(opp.id);
        setSavedOppIds(prev => new Set(prev).add(opp.id));
        setSavedOpps(prev => [...prev, opp]);
        showToast(`Saved "${opp.title}"`);
      }
    } catch { showToast('Failed to update saved list'); }
  }, [savedOppIds]);

  // ── Add to Planner ─────────────────────────────────────────────────────
  const handleAddToPlanner = useCallback((opp: OppUI) => {
    const exists = plannerEvents.some(e => e.opportunity_id === opp.id);
    if (exists) { showToast('Already in your planner'); return; }
    setPlannerEvents(prev => [...prev, {
      id: `plan-${Date.now()}`,
      title: opp.title,
      event_type: 'opportunity',
      event_date: opp.deadline,
      time: '09:00 AM',
      opportunity_id: opp.id,
    }]);
    showToast(`Added "${opp.title}" to planner`);
  }, [plannerEvents]);

  // ── Fetch team candidates ──────────────────────────────────────────────
  const fetchTeamCandidates = useCallback(async () => {
    setIsLoadingTeam(true);
    try {
      const oppId = selectedOpp?.id || opportunities[0]?.id || 'opp-001';
      const res = await api.teams.findMatches(oppId);
      if (res.success && res.data) {
        setTeamCandidates((res.data as any).candidates || []);
      }
    } catch { /* silent */ } finally { setIsLoadingTeam(false); }
  }, [selectedOpp, opportunities]);

  // ── Fetch team when entering Team Finder tab ───────────────────────────
  useEffect(() => {
    if (activeTab === 'Team Finder' && teamCandidates.length === 0) {
      fetchTeamCandidates();
    }
  }, [activeTab, fetchTeamCandidates]);

  // ── Invite to team ─────────────────────────────────────────────────────
  const handleInvite = (userId: string, name: string) => {
    setInvitedUsers(prev => new Set(prev).add(userId));
    showToast(`Invitation sent to ${name}`);
  };

  // ── Remove filter tag ──────────────────────────────────────────────────
  const removeFilter = (tag: string) => {
    setActiveFilters(prev => prev.filter(f => f !== tag));
  };

  // ── Open detail view ──────────────────────────────────────────────────
  const openDetail = (opp: OppUI) => {
    setSelectedOpp(opp);
    setSelectedView("Detail");
    fetchTrust(opp.id);
  };

  // ── Open roadmap drawer ────────────────────────────────────────────────
  const openRoadmap = () => {
    setDrawerOpen("roadmap");
    if (selectedOpp) fetchRoadmap(selectedOpp.id);
  };

  // ── Open official source ───────────────────────────────────────────────
  const openOfficialSource = () => {
    if (heroOpp?.sourceUrl) {
      window.open(heroOpp.sourceUrl, '_blank');
    } else if (heroOpp?.applicationUrl) {
      window.open(heroOpp.applicationUrl, '_blank');
    } else {
      showToast('No official source URL available for this opportunity');
    }
  };

  // Convenience: the "hero" opportunity shown on dashboard
  const heroOpp = selectedOpp || opportunities[0] || null;


  const navItems = [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "Explore", icon: Compass },
    { name: "My Opportunities", icon: Briefcase },
    { name: "Planner", icon: CalendarDays },
    { name: "Team Finder", icon: Users },
    { name: "Learning Journey", icon: Map },
    { name: "Trust & Evidence", icon: ShieldCheck },
    { name: "Profile", icon: User },
    { name: "Privacy Center", icon: ShieldAlert },
  ];

  const renderDashboard = () => (
    <motion.div
      key="dashboard"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-10"
    >
      {/* Live stats from backend */}
      <div className="grid grid-cols-5 gap-4">
        {[
          { label: "Profile Match", value: heroOpp ? `${heroOpp.matchScore}%` : "–", color: "text-success", border: "border-success/30" },
          { label: "Open Opportunities", value: String(dashStats.openCount || "–"), color: "text-textMain", border: "border-panel" },
          { label: "Strong Matches", value: String(dashStats.strongMatches || "–"), color: "text-secondary", border: "border-secondary/30" },
          { label: "Beginner Friendly", value: String(dashStats.beginnerFriendly || "–"), color: "text-textMain", border: "border-panel" },
          { label: "Sustainability", value: String(dashStats.sustainability || "–"), color: "text-success", border: "border-panel" },
        ].map((stat, i) => (
          <div key={i} className={`bg-panel border ${stat.border} rounded-lg p-5 flex flex-col justify-center`}>
            {isLoadingOpps ? (
              <Loader2 size={24} className="animate-spin text-textSub" />
            ) : (
              <span className={`text-3xl font-light ${stat.color}`}>{stat.value}</span>
            )}
            <span className="text-xs text-textSub uppercase tracking-wider mt-2">{stat.label}</span>
          </div>
        ))}
      </div>

      <div>
        <h2 className="text-sm uppercase tracking-widest text-textSub mb-6 flex items-center gap-2">
          <Target size={16} className="text-primary" /> Top Opportunities For You
          <button onClick={fetchRecommendations} className="ml-auto flex items-center gap-1 text-xs text-textSub hover:text-primary transition-colors">
            <RefreshCw size={12} /> Refresh
          </button>
        </h2>
        {isLoadingOpps && (
          <div className="flex items-center gap-3 text-textSub py-8">
            <Loader2 className="animate-spin" size={20} /> Loading live recommendations from backend…
          </div>
        )}
        {oppsError && (
          <div className="bg-risk/10 border border-risk/30 rounded-lg p-4 text-risk text-sm">{oppsError}</div>
        )}
        <div className="grid grid-cols-2 gap-6">
          {heroOpp && (
            <div
              onClick={() => openDetail(heroOpp)}
              className="bg-panel border border-secondary/20 rounded-lg p-6 hover:border-secondary/60 transition-colors cursor-pointer group relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 bg-secondary/10 border-b border-l border-secondary/20 px-3 py-1 rounded-bl-lg text-secondary text-xs font-semibold flex items-center gap-1">
                <CheckCircle2 size={12} /> {heroOpp.matchScore}% MATCH
              </div>
              <h3 className="text-xl font-medium text-textMain mt-2">{heroOpp.title}</h3>
              <p className="text-sm text-textSub mt-1">{heroOpp.organizer}</p>
              <div className="flex flex-wrap gap-2 mt-6">
                <span className={`px-2 py-1 border rounded text-xs ${heroOpp.eligibility === 'Eligible' ? 'bg-success/10 text-success border-success/20' : 'bg-pending/10 text-pending border-pending/20'}`}>{heroOpp.eligibility}</span>
                <span className="px-2 py-1 bg-base border border-panel rounded text-xs text-textSub">{heroOpp.cost}</span>
                <span className="px-2 py-1 bg-base border border-panel rounded text-xs text-textSub">{heroOpp.format}</span>
                {heroOpp.sustainability !== 'None' && <span className="px-2 py-1 bg-base border border-panel rounded text-xs text-textSub">{heroOpp.sustainability}</span>}
              </div>
              <div className="mt-8 pt-6 border-t border-base flex justify-between items-center">
                <div className="flex items-center gap-2 text-sm text-secondary">
                  <ShieldCheck size={16} /> Trust Score: {heroOpp.trustScore}/100
                </div>
                <span className="text-primary text-sm font-medium flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  Analyze <ArrowRight size={16} />
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );

  const renderExplore = () => (
    <motion.div
      key="explore"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-8"
    >
      <div className="flex gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-primary" size={20} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find free beginner-friendly AI hackathons I can attend remotely..."
            className="w-full bg-panel border border-primary/30 focus:border-primary outline-none rounded-lg py-4 pl-12 pr-4 text-textMain placeholder:text-textSub transition-colors"
          />
        </div>
        <button
          onClick={() => setActiveFilters([])}
          className="px-6 py-4 bg-panel border border-panel hover:border-textSub rounded-lg flex items-center gap-2 text-textMain transition-colors"
        >
          <Filter size={18} /> {activeFilters.length > 0 ? 'Clear Filters' : 'Filters'}
        </button>
      </div>

      <div className="flex gap-2 flex-wrap mb-6">
        {activeFilters.map(tag => (
          <span key={tag} onClick={() => removeFilter(tag)} className="px-3 py-1.5 bg-panel border border-secondary/30 text-secondary rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer hover:bg-secondary/10 transition-colors">
            {tag} <X size={12} />
          </span>
        ))}
        {activeFilters.length === 0 && <span className="text-xs text-textSub">No active filters — showing all opportunities</span>}
      </div>

      {isLoadingOpps && (
        <div className="flex items-center gap-3 text-textSub py-8">
          <Loader2 className="animate-spin" size={20} /> Fetching live opportunities from backend…
        </div>
      )}
      {oppsError && (
        <div className="bg-risk/10 border border-risk/30 rounded-lg p-4 text-risk text-sm mb-4">{oppsError}</div>
      )}
      <div className="grid grid-cols-2 gap-6">
        {filteredOpps.map(opp => (
          <div
            key={opp.id}
            onClick={() => openDetail(opp)}
            className="bg-panel border border-panel hover:border-secondary/40 rounded-lg p-6 cursor-pointer group relative overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="flex justify-between items-start mb-2">
                <h3 className="text-lg font-medium text-textMain max-w-[80%]">{opp.title}</h3>
                <div className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 ${opp.matchScore > 80 ? 'bg-secondary/10 text-secondary border border-secondary/20' : 'bg-base text-textSub border border-panel'}`}>
                  {opp.matchScore}% MATCH
                </div>
              </div>
              <p className="text-sm text-textSub">{opp.organizer}</p>
              <div className="flex flex-wrap gap-2 mt-4">
                <span className={`px-2 py-1 border rounded text-xs ${opp.eligibility === 'Eligible' ? 'bg-success/10 text-success border-success/20' : 'bg-pending/10 text-pending border-pending/20'}`}>
                  {opp.eligibility}
                </span>
                <span className="px-2 py-1 bg-base border border-panel rounded text-xs text-textSub">{opp.cost}</span>
                <span className="px-2 py-1 bg-base border border-panel rounded text-xs text-textSub">{opp.format}</span>
              </div>
            </div>
            <div className="mt-6 pt-4 border-t border-base flex justify-between items-center">
              <div className={`flex items-center gap-2 text-sm ${opp.trustScore > 80 ? 'text-secondary' : 'text-pending'}`}>
                {opp.trustScore > 80 ? <ShieldCheck size={16} /> : <AlertTriangle size={16} />}
                Trust: {opp.trustScore}/100
              </div>
              <span className="text-textSub group-hover:text-primary text-sm font-medium flex items-center gap-1 transition-colors">
                View Details <ArrowRight size={16} />
              </span>
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );

  const renderPlanner = () => {
    const defaultEvents = [
      { id: 'plan-d1', date: "10 Nov", title: "Docker Workshop", type: "Learning", time: "10:00 AM", conflict: false },
      { id: 'plan-d2', date: "12 Nov", title: "AI Hackathon Starts", type: "Opportunity", time: "09:00 AM", conflict: true },
      { id: 'plan-d3', date: "13 Nov", title: "Mid-Semester Exam", type: "Academic", time: "10:00 AM", conflict: true },
    ];
    const dynamicEvents = plannerEvents.map(e => ({
      id: e.id,
      date: e.event_date || 'TBA',
      title: e.title,
      type: e.event_type?.charAt(0).toUpperCase() + e.event_type?.slice(1) || 'Event',
      time: e.time || '09:00 AM',
      conflict: false,
    }));
    const allEvents = [...defaultEvents, ...dynamicEvents];
    const hasConflicts = allEvents.filter(e => e.conflict).length >= 2;

    return (
    <motion.div
      key="planner"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-8 max-w-4xl"
    >
      {hasConflicts && (
      <div className="bg-risk/10 border border-risk/30 rounded-lg p-5 flex items-start gap-4">
        <AlertTriangle className="text-risk shrink-0" size={24} />
        <div>
          <h3 className="text-risk font-medium mb-1">Schedule Conflict Detected</h3>
          <p className="text-sm text-textMain mb-3">Your saved "AI for Sustainable Cities Hackathon" (12-14 Nov) clashes with your "Mid-Semester Exam" (13 Nov).</p>
          <div className="flex gap-3">
            <button
              onClick={() => {
                setPlannerEvents(prev => prev.filter(e => e.event_type !== 'opportunity'));
                showToast('Prioritized exam — hackathon removed from planner');
              }}
              className="px-4 py-2 bg-risk text-white text-xs font-medium rounded hover:bg-risk/90"
            >Prioritize Exam & Drop Hackathon</button>
            <button
              onClick={() => { setActiveTab('Explore'); setSelectedView('Main'); }}
              className="px-4 py-2 bg-base border border-panel text-textMain text-xs font-medium rounded hover:border-textSub"
            >Find Alternative Hackathons</button>
          </div>
        </div>
      </div>
      )}

      <div className="relative border-l border-panel ml-4 space-y-8 pb-8">
        {allEvents.map((event, i) => (
          <div key={event.id || i} className="relative pl-8">
            <div className={`absolute -left-3 top-1 w-6 h-6 rounded-full border-4 border-base flex items-center justify-center ${event.conflict ? 'bg-risk' : 'bg-secondary'}`}></div>
            <div className="text-sm text-textSub mb-1">{event.date} • {event.time}</div>
            <div className={`bg-panel border rounded-lg p-4 ${event.conflict ? 'border-risk/30 shadow-[0_0_15px_rgba(230,57,70,0.1)]' : 'border-panel'}`}>
              <div className="text-xs uppercase tracking-widest text-textSub mb-2">{event.type}</div>
              <div className="text-lg text-textMain">{event.title}</div>
            </div>
          </div>
        ))}
      </div>
    </motion.div>
    );
  };

  const renderTeamFinder = () => {
    const fallbackCandidates = [
      { user_id: 'user-sarah-001', display_name: "Sarah J.", career_goal: "Frontend UI/UX", complementary_score: 96, skills: [{name:"React"},{name:"Figma"},{name:"Tailwind"}], reasoning: "Strong match because your ML skills perfectly complement her UI/UX expertise." },
      { user_id: 'user-rahul-001', display_name: "Rahul M.", career_goal: "Data Analyst", complementary_score: 82, skills: [{name:"Python"},{name:"Pandas"},{name:"Research"}], reasoning: "Good alignment on Python, but both of you lack deployment experience." }
    ];
    const candidates = teamCandidates.length > 0 ? teamCandidates : fallbackCandidates;

    return (
    <motion.div
      key="team"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-8"
    >
      <div className="bg-panel border border-panel rounded-lg p-6 flex justify-between items-center">
        <div>
          <h3 className="text-lg text-textMain mb-1">Your Target Role: Backend/ML Developer</h3>
          <p className="text-sm text-textSub">AI is finding teammates with complementary skills for the AI Hackathon.</p>
        </div>
        <button onClick={() => { setActiveTab('Profile'); setIsEditingProfile(true); }} className="px-4 py-2 bg-base border border-panel rounded text-sm text-textMain hover:border-textSub">Update Profile</button>
      </div>

      {isLoadingTeam && (
        <div className="flex items-center gap-3 text-textSub py-8"><Loader2 className="animate-spin" size={20} /> Finding compatible teammates…</div>
      )}

      <div className="grid grid-cols-2 gap-6">
        {candidates.map((user: any, i: number) => {
          const userId = user.user_id || `team-${i}`;
          const name = user.display_name || 'Unknown';
          const role = user.career_goal || 'Developer';
          const score = user.complementary_score || user.match || 0;
          const skills = (user.skills || []).map((s: any) => typeof s === 'string' ? s : s.name);
          const why = user.reasoning || user.why || 'Complementary skill set detected.';
          const isInvited = invitedUsers.has(userId);

          return (
          <div key={userId} className="bg-panel border border-panel rounded-lg p-6">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded bg-base border border-panel flex items-center justify-center text-textSub text-lg font-bold">
                  {name.charAt(0)}
                </div>
                <div>
                  <h4 className="text-lg text-textMain">{name}</h4>
                  <div className="text-sm text-textSub">{role}</div>
                </div>
              </div>
              <div className={`px-2 py-1 rounded text-xs font-bold ${score > 90 ? 'bg-success/10 text-success border border-success/20' : 'bg-base text-textSub border border-panel'}`}>
                {score}% COMPLEMENTARY
              </div>
            </div>
            
            <div className="bg-base rounded p-3 mb-4 border border-panel">
              <div className="text-xs text-textSub mb-1 flex items-center gap-1"><Zap size={12}/> AI Reasoning</div>
              <div className="text-sm text-textMain">{why}</div>
            </div>

            <div className="flex flex-wrap gap-2 mb-6">
              {skills.map((s: string) => <span key={s} className="px-2 py-1 bg-panel border border-secondary/20 text-secondary rounded text-xs">{s}</span>)}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => handleInvite(userId, name)}
                disabled={isInvited}
                className={`flex-1 py-2 text-sm rounded transition-colors ${isInvited ? 'bg-success/20 text-success border border-success/30 cursor-default' : 'bg-primary hover:bg-primary/90 text-white'}`}
              >{isInvited ? '✓ Invited' : 'Invite to Team'}</button>
              <button
                onClick={() => showToast(`Viewing ${name}'s full profile`)}
                className="px-4 py-2 bg-base border border-panel hover:border-textSub text-textMain text-sm rounded transition-colors"
              >View Profile</button>
            </div>
          </div>
          );
        })}
      </div>
    </motion.div>
    );
  };

  const renderPrivacyCenter = () => (
    <motion.div
      key="privacy"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="max-w-3xl space-y-8"
    >
      <div className="bg-panel border border-panel rounded-lg p-8">
        <h3 className="text-xl text-textMain mb-2 flex items-center gap-2"><ShieldCheck className="text-success" /> Privacy-First Intelligence</h3>
        <p className="text-sm text-textSub mb-8">Disha processes your data locally where possible and maintains a human-in-the-loop philosophy. No automatic applications are ever submitted on your behalf.</p>
        
        <div className="space-y-6">
          <div className="flex items-center justify-between py-4 border-b border-base">
            <div>
              <div className="text-textMain font-medium">Automatic Eligibility Checking</div>
              <div className="text-xs text-textSub mt-1">Allow AI to verify your profile against opportunity requirements.</div>
            </div>
            <ToggleRight className="text-success" size={32} />
          </div>
          <div className="flex items-center justify-between py-4 border-b border-base">
            <div>
              <div className="text-textMain font-medium">Team Formation Visibility</div>
              <div className="text-xs text-textSub mt-1">Allow others to see your complementary skill match score.</div>
            </div>
            <ToggleRight className="text-success" size={32} />
          </div>
          <div className="flex items-center justify-between py-4 border-b border-base">
            <div>
              <div className="text-textMain font-medium">External Web Scraping</div>
              <div className="text-xs text-textSub mt-1">Allow Disha to cross-reference your public GitHub profile.</div>
            </div>
            <ToggleRight className="text-textSub rotate-180" size={32} />
          </div>
        </div>
      </div>

      <div className="bg-risk/5 border border-risk/20 rounded-lg p-8">
        <h3 className="text-xl text-risk mb-2 flex items-center gap-2"><Trash2 /> Danger Zone</h3>
        <p className="text-sm text-textSub mb-6">Permanently delete your intelligence profile, saved opportunities, and skill map.</p>
        <button className="px-6 py-3 bg-risk hover:bg-risk/90 text-white font-medium rounded text-sm transition-colors shadow-[0_0_15px_rgba(230,57,70,0.2)]">
          Delete My Data
        </button>
      </div>
    </motion.div>
  );

  const renderDetail = () => (
    <motion.div
      key="detail"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="max-w-5xl mx-auto space-y-8"
    >
      <button 
        onClick={() => setSelectedView("Main")}
        className="text-textSub hover:text-textMain text-sm flex items-center gap-2 mb-6"
      >
        <ChevronRight className="rotate-180" size={16} /> Back
      </button>

      <div className="flex justify-between items-start">
        <div>
          <h2 className="text-4xl font-light tracking-tight text-textMain">{heroOpp?.title ?? "Opportunity"}</h2>
          <p className="text-lg text-textSub mt-2 flex items-center gap-2">
            {heroOpp?.organizer ?? ""}
            <span className="w-1 h-1 rounded-full bg-panel"></span>
            <span className="text-sm text-secondary flex items-center gap-1 border border-secondary/20 bg-secondary/5 px-2 py-0.5 rounded">
              <CheckCircle2 size={12} /> Verified
            </span>
          </p>
        </div>
        <div className="flex gap-4">
          <button
            onClick={(e) => { e.stopPropagation(); if (heroOpp) handleSaveOpp(heroOpp); }}
            className={`px-6 py-2 border rounded text-sm font-medium transition-colors ${heroOpp && savedOppIds.has(heroOpp.id) ? 'border-success/30 bg-success/10 text-success' : 'border-panel hover:border-textSub bg-panel'}`}
          >
            {heroOpp && savedOppIds.has(heroOpp.id) ? '✓ Saved' : 'Save'}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); if (heroOpp) handleAddToPlanner(heroOpp); }}
            className="px-6 py-2 bg-primary hover:bg-primary/90 text-white rounded text-sm font-medium flex items-center gap-2 shadow-[0_0_20px_rgba(193,59,42,0.3)] transition-all"
          >
            Add to Planner
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4 mt-8">
        <div 
          onClick={() => setDrawerOpen("trust")}
          className="col-span-1 bg-panel border border-secondary/30 rounded-lg p-5 cursor-pointer hover:bg-panel/80 transition-colors"
        >
          <span className="text-xs text-textSub uppercase tracking-wider block mb-2">Trust Score</span>
          <div className="text-3xl font-light text-secondary flex items-baseline gap-1">
            {heroOpp?.trustScore ?? "–"}<span className="text-sm text-textSub">/100</span>
          </div>
          <p className="text-xs text-textSub mt-2 flex items-center gap-1">
            <ExternalLink size={12} /> Click to view evidence
          </p>
        </div>
        <div className="col-span-1 bg-panel border border-success/30 rounded-lg p-5">
          <span className="text-xs text-textSub uppercase tracking-wider block mb-2">Eligibility</span>
          <div className="text-xl font-medium text-success flex items-center gap-2 mt-3">
            <CheckCircle2 size={20} /> Eligible
          </div>
        </div>
        <div className="col-span-2 bg-panel border border-panel rounded-lg p-5 flex flex-wrap gap-x-8 gap-y-4 items-center">
          <div>
            <span className="text-xs text-textSub uppercase block mb-1">Deadline</span>
            <span className="text-sm text-textMain">{heroOpp?.deadline ?? "TBA"}</span>
          </div>
          <div>
            <span className="text-xs text-textSub uppercase block mb-1">Cost</span>
            <span className="text-sm text-textMain">{heroOpp?.cost ?? "–"}</span>
          </div>
          <div>
            <span className="text-xs text-textSub uppercase block mb-1">Format</span>
            <span className="text-sm text-textMain">{heroOpp?.format ?? "–"}</span>
          </div>
          <div>
            <span className="text-xs text-textSub uppercase block mb-1">Team Size</span>
            <span className="text-sm text-pending">{heroOpp?.teamSize ?? "–"}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-8 mt-8">
        <div className="col-span-2 space-y-6">
          <div className="bg-panel border border-panel rounded-lg p-8">
            <h3 className="text-xs uppercase tracking-widest text-textSub mb-4 border-b border-base pb-4">Explainable AI Analysis</h3>
            
            <div className="grid grid-cols-2 gap-8">
              <div>
                <h4 className="text-success text-sm font-medium mb-3 flex items-center gap-2">
                  <CheckCircle2 size={16} /> WHY THIS?
                </h4>
                <ul className="space-y-3">
                  {(heroOpp?.whyThis || []).map((reason, i) => (
                    <li key={i} className="text-sm text-textMain flex items-start gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-success/50 mt-1.5 shrink-0"></div>
                      {reason}
                    </li>
                  ))}
                  {(!heroOpp?.whyThis || heroOpp.whyThis.length === 0) && <li className="text-sm text-textSub">Loading analysis…</li>}
                </ul>
              </div>
              <div>
                <h4 className="text-pending text-sm font-medium mb-3 flex items-center gap-2">
                  <AlertTriangle size={16} /> WHY NOT?
                </h4>
                <ul className="space-y-3">
                  {(heroOpp?.whyNot || []).map((reason, i) => (
                    <li key={i} className="text-sm text-textMain flex items-start gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-pending/50 mt-1.5 shrink-0"></div>
                      {reason}
                    </li>
                  ))}
                  {(!heroOpp?.whyNot || heroOpp.whyNot.length === 0) && <li className="text-sm text-textSub italic">No blockers identified.</li>}
                </ul>
                
                <div className="mt-8">
                  <h4 className="text-risk text-sm font-medium mb-3 flex items-center gap-2">
                    <XCircle size={16} /> SKILL GAP IDENTIFIED
                  </h4>
                  <div className="flex gap-2 flex-wrap">
                    {(heroOpp?.skillGaps || []).length > 0
                      ? heroOpp!.skillGaps.map(gap => (
                          <span key={gap} className="px-2 py-1 bg-risk/10 border border-risk/20 text-risk text-xs rounded">{gap}</span>
                        ))
                      : <span className="text-xs text-success">No skill gaps — you are ready!</span>
                    }
                  </div>
                  <button
                    onClick={openRoadmap}
                    className="mt-4 text-xs text-primary border border-primary/30 px-3 py-1.5 rounded hover:bg-primary/10 transition-colors"
                  >
                    Generate Readiness Roadmap
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-span-1 space-y-6">
          <div className="bg-panel border border-panel rounded-lg p-6">
            <h3 className="text-xs uppercase tracking-widest text-textSub mb-4">Opportunity Value</h3>
            <div className="space-y-4">
              {[
                { label: "Skill Match", score: Math.round(heroOpp?.matchBreakdown?.skill_match ?? 85) },
                { label: "Career Relevance", score: Math.round(heroOpp?.matchBreakdown?.career_match ?? 70) },
                { label: "Accessibility", score: Math.round(heroOpp?.matchBreakdown?.accessibility_match ?? 80) },
                { label: "Budget Fit", score: Math.round(heroOpp?.matchBreakdown?.budget_match ?? 90) },
              ].map(metric => (
                <div key={metric.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-textSub">{metric.label}</span>
                    <span className="text-textMain">{metric.score}</span>
                  </div>
                  <div className="h-1 w-full bg-base rounded-full overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${metric.score}%` }}></div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-panel border border-panel rounded-lg p-6">
            <h3 className="text-xs uppercase tracking-widest text-textSub mb-4">Next Steps</h3>
            <button 
              onClick={() => { setActiveTab("Team Finder"); setSelectedView("Main"); }}
              className="w-full py-3 bg-base border border-textSub/20 hover:border-textSub/50 text-sm text-textMain rounded mb-3 flex items-center justify-center gap-2 transition-colors"
            >
              <Users size={16} /> Find Compatible Teammates
            </button>
            <button
              onClick={openOfficialSource}
              className="w-full py-3 bg-base border border-textSub/20 hover:border-textSub/50 text-sm text-textMain rounded flex items-center justify-center gap-2 transition-colors"
            >
              <FileText size={16} /> Open Official Source
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );

  const renderMyOpportunities = () => {
    const displayOpps = myOppsTab === 'saved' ? (savedOpps.length > 0 ? savedOpps : opportunities.slice(0, 4)) : [];

    return (
    <motion.div
      key="my-opps"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-8"
    >
      <div className="flex gap-4 mb-6 border-b border-panel pb-4">
        <button onClick={() => setMyOppsTab('saved')} className={`pb-4 -mb-4 transition-colors ${myOppsTab === 'saved' ? 'text-primary font-medium border-b-2 border-primary' : 'text-textSub hover:text-textMain'}`}>Saved ({savedOpps.length || opportunities.slice(0,4).length})</button>
        <button onClick={() => setMyOppsTab('applied')} className={`pb-4 -mb-4 transition-colors ${myOppsTab === 'applied' ? 'text-primary font-medium border-b-2 border-primary' : 'text-textSub hover:text-textMain'}`}>Applied (0)</button>
        <button onClick={() => setMyOppsTab('completed')} className={`pb-4 -mb-4 transition-colors ${myOppsTab === 'completed' ? 'text-primary font-medium border-b-2 border-primary' : 'text-textSub hover:text-textMain'}`}>Completed (0)</button>
      </div>
      <div className="grid grid-cols-2 gap-6">
        {displayOpps.map(opp => (
          <div key={opp.id + "-saved"} className="bg-panel border border-panel rounded-lg p-6 relative">
             <div className="flex justify-between items-start mb-2">
               <h3 className="text-lg font-medium text-textMain">{opp.title}</h3>
               <button onClick={() => handleSaveOpp(opp)} className="text-textSub hover:text-risk transition-colors"><Trash2 size={16}/></button>
             </div>
             <p className="text-sm text-textSub mb-4">{opp.organizer}</p>
             <div className="flex items-center gap-4 text-sm text-textSub">
               <span className="flex items-center gap-1"><Clock size={14}/> Deadline: {opp.deadline}</span>
               <span className="flex items-center gap-1 text-primary"><Zap size={14}/> {opp.matchScore}% match</span>
             </div>
             <div className="mt-4 flex gap-2">
               <button onClick={() => openDetail(opp)} className="flex-1 bg-primary text-white text-sm py-2 rounded">View Details</button>
             </div>
          </div>
        ))}
        {displayOpps.length === 0 && (
          <div className="col-span-2 text-center text-textSub py-8">
            {myOppsTab === 'saved' ? 'No saved opportunities yet. Explore to find matches!' : `No ${myOppsTab} opportunities yet.`}
          </div>
        )}
      </div>
    </motion.div>
    );
  };

  const renderLearningJourney = () => (
    <motion.div
      key="learning"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-8 max-w-4xl"
    >
      <div className="bg-panel border border-panel rounded-lg p-6 flex justify-between items-center">
        <div>
           <h3 className="text-xl text-textMain">AI/ML Engineer Path</h3>
           <p className="text-sm text-textSub">Level: Intermediate • 3 Active Goals</p>
        </div>
        <div className="text-right">
           <div className="text-2xl font-light text-success">65%</div>
           <div className="text-xs text-textSub">Career Readiness</div>
        </div>
      </div>
      
      <div className="space-y-4">
        <h4 className="text-sm uppercase tracking-widest text-textSub">Current Focus Areas</h4>
        
        <div className="bg-panel border border-primary/30 rounded-lg p-5">
           <div className="flex justify-between items-center mb-2">
             <span className="text-primary font-medium flex items-center gap-2"><Target size={16}/> Model Deployment</span>
             <span className="text-sm text-textSub">2/3 Completed</span>
           </div>
           <div className="h-1.5 bg-base rounded-full overflow-hidden mb-4">
             <div className="h-full bg-primary w-2/3"></div>
           </div>
           <div className="space-y-2 pl-6 border-l-2 border-base">
             <div className="text-sm text-textSub flex items-center gap-2"><CheckCircle2 size={14} className="text-success"/> Learn Docker Basics</div>
             <div className="text-sm text-textSub flex items-center gap-2"><CheckCircle2 size={14} className="text-success"/> Build FastAPI Wrapper</div>
             <div className="text-sm text-textMain flex items-center gap-2"><Clock size={14} className="text-primary"/> Deploy on Render <button className="ml-auto text-xs bg-base px-2 py-1 rounded">Continue</button></div>
           </div>
        </div>
      </div>
    </motion.div>
  );

  const renderTrustEvidence = () => (
    <motion.div
      key="trust-main"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-8 max-w-4xl"
    >
      <div className="grid grid-cols-3 gap-6">
        <div className="bg-panel border border-panel rounded-lg p-6">
          <div className="text-3xl font-light text-secondary mb-1">94%</div>
          <div className="text-sm text-textSub">Average Platform Trust</div>
        </div>
        <div className="bg-panel border border-panel rounded-lg p-6">
          <div className="text-3xl font-light text-textMain mb-1">142</div>
          <div className="text-sm text-textSub">Sources Verified Today</div>
        </div>
        <div className="bg-panel border border-panel rounded-lg p-6">
          <div className="text-3xl font-light text-risk mb-1">12</div>
          <div className="text-sm text-textSub">Contradictions Flagged</div>
        </div>
      </div>
      
      <div className="bg-panel border border-panel rounded-lg p-6">
        <h3 className="text-lg font-medium text-textMain mb-4 flex items-center gap-2"><ShieldCheck className="text-secondary"/> Global Verification Log</h3>
        <div className="space-y-4">
          <div className="flex justify-between items-center py-3 border-b border-base">
            <div>
              <div className="text-sm text-textMain font-medium">Contradiction Detected: HackNY 2026</div>
              <div className="text-xs text-textSub mt-1">Source A (Oct 10) differs from Source B (Oct 12). Trust score penalized by 15.</div>
            </div>
            <span className="text-xs px-2 py-1 bg-risk/10 text-risk rounded">Flagged</span>
          </div>
          <div className="flex justify-between items-center py-3 border-b border-base">
            <div>
              <div className="text-sm text-textMain font-medium">Canonical Merge: Web3 Summit</div>
              <div className="text-xs text-textSub mt-1">Deduplication engine merged 3 identical listings into one canonical source.</div>
            </div>
            <span className="text-xs px-2 py-1 bg-secondary/10 text-secondary rounded">Merged</span>
          </div>
        </div>
      </div>
    </motion.div>
  );

  const renderProfile = () => {
    if (isEditingProfile) {
      return (
        <motion.div key="profile-edit" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-8 max-w-4xl">
          <div className="flex justify-between items-center mb-6 border-b border-panel pb-6">
             <div>
                <h2 className="text-2xl font-light text-textMain">Edit Profile & Priorities</h2>
                <p className="text-textSub mt-1">Update your AI matching preferences.</p>
             </div>
             <div className="flex gap-3">
               <button onClick={() => setIsEditingProfile(false)} className="px-4 py-2 border border-panel text-textSub hover:text-textMain rounded transition-colors text-sm">Cancel</button>
               <button onClick={() => {
                 handleSaveProfile().then(() => setIsEditingProfile(false));
               }} className="px-4 py-2 bg-primary text-white rounded transition-colors text-sm shadow-[0_0_15px_rgba(193,59,42,0.3)]">Save Changes</button>
             </div>
          </div>
          
          <div className="space-y-6">
             <div className="bg-panel border border-panel rounded-lg p-6">
                <h3 className="text-sm uppercase tracking-widest text-textSub mb-4">Interests & Skills</h3>
                <div className="flex flex-wrap gap-2 mb-4">
                  {['Python', 'Java', 'React', 'Machine Learning'].map(skill => (
                    <span key={skill} className="px-3 py-1.5 bg-success/10 border border-success/20 text-success rounded flex items-center gap-2 text-sm">{skill} <X size={14} className="cursor-pointer"/></span>
                  ))}
                  <button className="px-3 py-1.5 bg-base border border-panel text-textSub hover:text-textMain rounded text-sm flex items-center gap-1"><Plus size={14}/> Add Skill</button>
                </div>
             </div>

             <div className="bg-panel border border-panel rounded-lg p-6">
                <h3 className="text-sm uppercase tracking-widest text-textSub mb-4">Matching Priorities</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-textSub block mb-2">Preferred Format</label>
                    <select className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors">
                      <option>Remote / Online</option>
                      <option>In-Person</option>
                      <option>Hybrid</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-textSub block mb-2">Availability</label>
                    <select className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors">
                      <option>Weekends</option>
                      <option>Evenings</option>
                      <option>Flexible</option>
                    </select>
                  </div>
                </div>
             </div>
          </div>
        </motion.div>
      );
    }

    return (
    <motion.div
      key="profile-main"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-8 max-w-4xl"
    >
      <div className="flex items-end justify-between">
        <div className="flex items-center gap-6">
          <div className="w-24 h-24 rounded-xl bg-panel border-2 border-primary/30 flex items-center justify-center text-4xl text-secondary font-light">
            {userInitials}
          </div>
          <div>
            <h2 className="text-2xl font-medium text-textMain">{userName}</h2>
            <p className="text-textSub">2nd Year Computer Science Engineering</p>
            <div className="flex gap-2 mt-2">
              <span className="px-2 py-1 bg-base border border-panel rounded text-xs text-textSub flex items-center gap-1"><MapPin size={12}/> Bangalore, India</span>
              <span className="px-2 py-1 bg-base border border-panel rounded text-xs text-textSub flex items-center gap-1"><Zap size={12}/> AI/ML Focus</span>
            </div>
          </div>
        </div>
        <button onClick={() => setIsEditingProfile(true)} className="px-4 py-2 border border-primary/30 text-primary hover:bg-primary/10 rounded transition-colors text-sm">Edit Profile</button>
      </div>

      <div className="grid grid-cols-2 gap-8">
        <div className="bg-panel border border-panel rounded-lg p-6">
          <h3 className="text-sm uppercase tracking-widest text-textSub mb-4">Verified Skills</h3>
          <div className="flex flex-wrap gap-2">
            <span className="px-3 py-1.5 bg-success/10 border border-success/20 text-success rounded text-sm">Python (Advanced)</span>
            <span className="px-3 py-1.5 bg-success/10 border border-success/20 text-success rounded text-sm">Java (Intermediate)</span>
            <span className="px-3 py-1.5 bg-success/10 border border-success/20 text-success rounded text-sm">Basic ML</span>
            <span className="px-3 py-1.5 bg-base border border-panel text-textSub rounded text-sm">Web Dev</span>
          </div>
        </div>

        <div className="bg-panel border border-panel rounded-lg p-6">
          <h3 className="text-sm uppercase tracking-widest text-textSub mb-4">Discovery Preferences</h3>
          <ul className="space-y-3">
            <li className="flex justify-between text-sm"><span className="text-textSub">Budget</span><span className="text-textMain">Free / Low-cost</span></li>
            <li className="flex justify-between text-sm"><span className="text-textSub">Format</span><span className="text-textMain">Remote / Online</span></li>
            <li className="flex justify-between text-sm"><span className="text-textSub">Availability</span><span className="text-textMain">Weekends</span></li>
            <li className="flex justify-between text-sm"><span className="text-textSub">Sustainability</span><span className="text-textMain flex items-center gap-1 text-success"><CheckCircle2 size={14}/> Interested</span></li>
          </ul>
        </div>
      </div>
    </motion.div>
    );
  };

  const renderAuth = () => (
    <div className="h-screen w-full bg-base text-textMain relative overflow-hidden font-sans flex flex-col items-center justify-center">
      <div className="noise-overlay opacity-40"></div>
      
      <div className="absolute top-8 left-8 flex items-center gap-3 z-20 cursor-pointer" onClick={() => setActiveTab("Landing")}>
        <div className="w-8 h-8 bg-primary rounded flex items-center justify-center font-bold text-white tracking-widest border border-secondary/30">D</div>
        <span className="text-xl font-semibold tracking-wide">DISHA</span>
      </div>

      <div className="w-full max-w-md bg-panel border border-panel rounded-2xl shadow-2xl p-10 z-10 relative">
        <h2 className="text-3xl font-light text-textMain mb-2">{authMode === 'login' ? 'Welcome Back' : 'Create Account'}</h2>
        <p className="text-textSub mb-8">{authMode === 'login' ? 'Enter your details to access your portal.' : 'Begin your intelligent discovery journey.'}</p>
        
        <div className="space-y-4 mb-6">
          {authMode === 'register' && (
             <input type="text" placeholder="Full Name" value={userName} onChange={(e) => {
               setUserName(e.target.value);
               const initials = e.target.value.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
               setUserInitials(initials || "U");
             }} className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors" />
          )}
          <input type="email" placeholder="Email Address" className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors" />
          <input type="password" placeholder="Password" className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors" />
        </div>

        <button 
          onClick={() => setActiveTab(authMode === 'register' ? "Onboarding" : "Dashboard")}
          className="w-full py-3 bg-primary hover:bg-primary/90 text-white rounded font-medium flex items-center justify-center gap-2 transition-all shadow-[0_0_15px_rgba(193,59,42,0.3)] mb-4"
        >
          {authMode === 'login' ? 'Sign In' : 'Sign Up'} <ArrowRight size={18} />
        </button>

        <p className="text-sm text-textSub text-center mt-6">
          {authMode === 'login' ? "Don't have an account? " : "Already have an account? "}
          <button onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')} className="text-primary hover:underline font-medium">
            {authMode === 'login' ? 'Register' : 'Sign In'}
          </button>
        </p>
      </div>
    </div>
  );

  const renderLanding = () => (
    <div className="h-screen w-full bg-base text-textMain relative overflow-hidden font-sans">
      <div className="noise-overlay opacity-40"></div>
      
      <nav className="absolute top-0 w-full p-8 flex justify-between items-center z-20">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-primary rounded flex items-center justify-center font-bold text-white tracking-widest border border-secondary/30">
            D
          </div>
          <span className="text-xl font-semibold tracking-wide">DISHA</span>
        </div>
        <div className="flex gap-6">
          <button className="text-sm font-medium text-textSub hover:text-textMain transition-colors">Platform</button>
          <button className="text-sm font-medium text-textSub hover:text-textMain transition-colors">Trust</button>
          <button className="text-sm font-medium text-textSub hover:text-textMain transition-colors">Equity</button>
        </div>
        <button onClick={() => { setActiveTab("Auth"); setAuthMode("register"); }} className="px-6 py-2 bg-primary hover:bg-primary/90 text-white rounded text-sm font-medium shadow-[0_0_20px_rgba(193,59,42,0.3)] transition-all">
          Build Opportunity Profile
        </button>
      </nav>

      <div className="h-full flex items-center justify-center relative z-10 px-10">
        <div className="max-w-6xl w-full grid grid-cols-2 gap-20 items-center">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-secondary/10 border border-secondary/30 rounded-full text-secondary text-xs font-semibold mb-6">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse"></span>
              Agentic Intelligence Online
            </div>
            <h1 className="text-6xl font-light leading-tight tracking-tight mb-6 text-textMain">
              Discover opportunities <br/><span className="text-primary font-medium italic">built for your future.</span>
            </h1>
            <p className="text-lg text-textSub mb-10 max-w-lg leading-relaxed">
              Don't make students search for opportunities. Make opportunities intelligently discoverable. Disha verifies, maps, and guides your practical learning journey.
            </p>
            <div className="flex gap-4">
              <button onClick={() => { setActiveTab("Auth"); setAuthMode("register"); }} className="px-8 py-4 bg-primary hover:bg-primary/90 text-white rounded font-medium text-lg flex items-center gap-2 shadow-[0_0_25px_rgba(193,59,42,0.4)] transition-all group">
                Start Profiling <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
              </button>
              <button onClick={() => { setActiveTab("Auth"); setAuthMode("login"); }} className="px-8 py-4 bg-panel border border-panel hover:border-textSub text-textMain rounded font-medium text-lg transition-colors">
                Explore Demo
              </button>
            </div>
          </motion.div>

          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1, delay: 0.2 }}
            className="relative h-[600px] perspective-1000"
          >
            <motion.div 
              animate={{ rotateY: [0, 5, 0, -5, 0], rotateX: [0, 5, 0, -5, 0] }}
              transition={{ repeat: Infinity, duration: 10, ease: "easeInOut" }}
              className="absolute inset-0 bg-panel border border-secondary/30 rounded-2xl shadow-2xl p-6 transform-style-3d"
            >
              <div className="h-full flex flex-col">
                <div className="flex justify-between items-center mb-6 border-b border-base pb-4">
                  <div className="text-sm text-textSub uppercase tracking-widest flex items-center gap-2">
                    <ShieldCheck size={16} className="text-secondary" /> Neural Match Engine
                  </div>
                  <div className="text-xs bg-success/10 text-success border border-success/30 px-2 py-1 rounded">Syncing</div>
                </div>
                
                <div className="flex-1 relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart cx="50%" cy="50%" outerRadius="80%" data={[
                      { subject: 'ML Skills', A: 120, fullMark: 150 },
                      { subject: 'Eligibility', A: 98, fullMark: 150 },
                      { subject: 'Format Match', A: 86, fullMark: 150 },
                      { subject: 'Trust Score', A: 99, fullMark: 150 },
                      { subject: 'SDG Impact', A: 85, fullMark: 150 },
                      { subject: 'Cost', A: 65, fullMark: 150 },
                    ]}>
                      <PolarGrid stroke="#3a3229" />
                      <PolarAngleAxis dataKey="subject" tick={{ fill: '#9C9184', fontSize: 10 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 150]} tick={false} axisLine={false} />
                      <Radar name="Student Match" dataKey="A" stroke="#C13B2A" fill="#C13B2A" fillOpacity={0.4} />
                    </RadarChart>
                  </ResponsiveContainer>
                  
                  <motion.div 
                    animate={{ y: [0, -10, 0] }}
                    transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
                    className="absolute top-10 -left-10 bg-panel border border-secondary/40 px-4 py-3 rounded-lg shadow-xl backdrop-blur-md flex items-center gap-3"
                  >
                    <div className="w-8 h-8 rounded-full bg-secondary/20 flex items-center justify-center text-secondary"><CheckCircle2 size={16} /></div>
                    <div>
                      <div className="text-xs text-textSub">Trust Verification</div>
                      <div className="text-sm font-medium text-textMain">Score: 92/100</div>
                    </div>
                  </motion.div>

                  <motion.div 
                    animate={{ y: [0, 10, 0] }}
                    transition={{ repeat: Infinity, duration: 5, delay: 1, ease: "easeInOut" }}
                    className="absolute bottom-20 -right-8 bg-panel border border-primary/40 px-4 py-3 rounded-lg shadow-xl backdrop-blur-md flex items-center gap-3"
                  >
                    <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary"><Target size={16} /></div>
                    <div>
                      <div className="text-xs text-textSub">Skill Gap Found</div>
                      <div className="text-sm font-medium text-textMain">Docker Deployment</div>
                    </div>
                  </motion.div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </div>
  );

  const renderOnboarding = () => (
    <div className="h-screen w-full bg-base text-textMain relative overflow-hidden font-sans flex flex-col items-center justify-center">
      <div className="noise-overlay opacity-40"></div>
      
      <div className="absolute top-8 left-8 flex items-center gap-3 z-20 cursor-pointer" onClick={() => setActiveTab("Landing")}>
        <div className="w-8 h-8 bg-primary rounded flex items-center justify-center font-bold text-white tracking-widest border border-secondary/30">D</div>
        <span className="text-xl font-semibold tracking-wide">DISHA</span>
      </div>

      <div className="w-full max-w-2xl bg-panel border border-panel rounded-2xl shadow-2xl p-10 z-10 relative">
        <div className="flex justify-between items-center mb-8">
          <div className="text-sm text-textSub uppercase tracking-widest">Step {onboardingStep} of 6</div>
          <div className="flex gap-1">
            {[1,2,3,4,5,6].map(step => (
              <div key={step} className={`h-1.5 w-8 rounded-full transition-colors ${step <= onboardingStep ? 'bg-primary' : 'bg-base border border-panel'}`}></div>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={onboardingStep}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.3 }}
            className="min-h-[250px]"
          >
            {onboardingStep === 1 && (
              <div>
                <h2 className="text-3xl font-light text-textMain mb-2">01. Identity</h2>
                <p className="text-textSub mb-8">Let's start with the basics. Who are you?</p>
                <div className="space-y-4">
                  <input type="text" placeholder="Full Name" value={userName} onChange={(e) => {
                    setUserName(e.target.value);
                    const initials = e.target.value.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
                    setUserInitials(initials || "U");
                  }} className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors" />
                  <input type="text" placeholder="Current Year / Education" className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors" defaultValue="2nd Year B.Tech CSE" />
                </div>
              </div>
            )}
            {onboardingStep === 2 && (
              <div>
                <h2 className="text-3xl font-light text-textMain mb-2">02. Skills Matrix</h2>
                <p className="text-textSub mb-8">What technologies have you worked with?</p>
                <div className="flex flex-wrap gap-3">
                  {['Python', 'Java', 'React', 'TypeScript', 'Machine Learning', 'Docker', 'AWS', 'Figma', 'C++'].map(skill => {
                    const isSelected = selectedSkills.includes(skill);
                    return (
                      <div 
                        key={skill} 
                        onClick={() => setSelectedSkills(prev => isSelected ? prev.filter(s => s !== skill) : [...prev, skill])}
                        className={`px-4 py-2 border rounded-lg cursor-pointer transition-colors ${isSelected ? 'bg-secondary/10 border-secondary text-secondary' : 'bg-base border-panel text-textSub hover:border-textMain'}`}>
                        {skill}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {onboardingStep === 3 && (
              <div>
                <h2 className="text-3xl font-light text-textMain mb-2">03. Career Goals</h2>
                <p className="text-textSub mb-8">What role are you ultimately aiming for?</p>
                <input type="text" placeholder="e.g. AI/ML Engineer, Full Stack Developer..." className="w-full bg-base border border-panel rounded-lg px-4 py-3 text-textMain outline-none focus:border-primary transition-colors" defaultValue="AI/ML Engineer" />
              </div>
            )}
            {onboardingStep === 4 && (
              <div>
                <h2 className="text-3xl font-light text-textMain mb-2">04. Preferences</h2>
                <p className="text-textSub mb-8">How do you prefer to learn and participate?</p>
                <div className="grid grid-cols-2 gap-4">
                  {['Remote', 'In-Person', 'Hybrid'].map(fmt => (
                    <div 
                      key={fmt}
                      onClick={() => setPrefFormat(prev => prev.includes(fmt) ? prev.filter(f => f !== fmt) : [...prev, fmt])}
                      className={`rounded-lg p-4 cursor-pointer flex items-center justify-between border transition-colors ${prefFormat.includes(fmt) ? 'bg-secondary/10 border-secondary text-secondary' : 'bg-base border-panel text-textSub hover:border-textMain'}`}>
                      {fmt} {prefFormat.includes(fmt) && <CheckCircle2 size={16}/>}
                    </div>
                  ))}
                  {['Hackathons', 'Bootcamps'].map(typ => (
                    <div 
                      key={typ}
                      onClick={() => setPrefType(prev => prev.includes(typ) ? prev.filter(t => t !== typ) : [...prev, typ])}
                      className={`rounded-lg p-4 cursor-pointer flex items-center justify-between border transition-colors ${prefType.includes(typ) ? 'bg-secondary/10 border-secondary text-secondary' : 'bg-base border-panel text-textSub hover:border-textMain'}`}>
                      {typ} {prefType.includes(typ) && <CheckCircle2 size={16}/>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {onboardingStep === 5 && (
              <div>
                <h2 className="text-3xl font-light text-textMain mb-2">05. Availability</h2>
                <p className="text-textSub mb-8">When do you have time for external opportunities?</p>
                <div className="flex gap-3">
                  {['Weekends', 'Evenings', 'Summer'].map(time => (
                    <div 
                      key={time}
                      onClick={() => setPrefAvailability(time)}
                      className={`flex-1 rounded-lg p-4 text-center cursor-pointer border transition-colors ${prefAvailability === time ? 'bg-secondary/10 border-secondary text-secondary' : 'bg-base border-panel text-textSub hover:border-textMain'}`}>
                      {time}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {onboardingStep === 6 && (
              <div>
                <h2 className="text-3xl font-light text-textMain mb-2">06. Impact & Accessibility</h2>
                <p className="text-textSub mb-8">Help us apply an equity lens to your recommendations.</p>
                <div className="space-y-4">
                  <div onClick={() => setPrefFree(!prefFree)} className="flex justify-between items-center bg-base border border-panel rounded-lg p-4 cursor-pointer hover:border-textMain transition-colors">
                    <div>
                      <div className="text-textMain font-medium">Free / Stipend only</div>
                      <div className="text-xs text-textSub">Prioritize zero-cost opportunities</div>
                    </div>
                    <ToggleRight className={`transition-colors ${prefFree ? "text-success" : "text-textSub rotate-180"}`} size={28} />
                  </div>
                  <div onClick={() => setPrefSustainable(!prefSustainable)} className="flex justify-between items-center bg-base border border-panel rounded-lg p-4 cursor-pointer hover:border-textMain transition-colors">
                    <div>
                      <div className="text-textMain font-medium">Sustainability Focus</div>
                      <div className="text-xs text-textSub">Prioritize SDG-aligned impact projects</div>
                    </div>
                    <ToggleRight className={`transition-colors ${prefSustainable ? "text-success" : "text-textSub rotate-180"}`} size={28} />
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="flex justify-between mt-10 pt-6 border-t border-base">
          <button 
            onClick={() => setOnboardingStep(Math.max(1, onboardingStep - 1))}
            className={`px-6 py-2 text-textSub hover:text-textMain font-medium transition-colors ${onboardingStep === 1 ? 'invisible' : ''}`}
          >
            Back
          </button>
          <button 
            onClick={() => {
              if (onboardingStep < 6) {
                setOnboardingStep(onboardingStep + 1);
              } else {
                handleSaveProfile().then(() => setActiveTab("Dashboard"));
              }
            }}
            className="px-8 py-2 bg-primary hover:bg-primary/90 text-white rounded font-medium flex items-center gap-2 transition-all shadow-[0_0_15px_rgba(193,59,42,0.3)]"
          >
            {onboardingStep === 6 ? "Generate Profile" : "Continue"} <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );

  const renderContent = () => {
    if (selectedView === "Detail") return renderDetail();
    
    switch (activeTab) {
      case "Dashboard": return renderDashboard();
      case "Explore": return renderExplore();
      case "Planner": return renderPlanner();
      case "Team Finder": return renderTeamFinder();
      case "Privacy Center": return renderPrivacyCenter();
      case "My Opportunities": return renderMyOpportunities();
      case "Learning Journey": return renderLearningJourney();
      case "Trust & Evidence": return renderTrustEvidence();
      case "Profile": return renderProfile();
      default: return renderDashboard();
    }
  };

  if (activeTab === "Landing") return renderLanding();
  if (activeTab === "Auth") return renderAuth();
  if (activeTab === "Onboarding") return renderOnboarding();

  return (
    <div className="flex h-screen bg-base text-textMain font-sans overflow-hidden">
      <div className="noise-overlay"></div>

      <nav className="w-64 border-r border-panel bg-base flex flex-col z-10">
        <div className="p-6 flex items-center gap-3">
          <div className="w-8 h-8 bg-primary rounded flex items-center justify-center font-bold text-white tracking-widest border border-secondary/30">
            D
          </div>
          <span className="text-xl font-semibold tracking-wide">DISHA</span>
        </div>

        <div className="flex-1 py-4 flex flex-col gap-1 px-4 overflow-y-auto">
          {navItems.map((item) => (
            <button
              key={item.name}
              onClick={() => {
                setActiveTab(item.name);
                setSelectedView("Main"); 
              }}
              className={`flex items-center gap-3 px-4 py-3 rounded-md transition-all duration-200 ${
                activeTab === item.name && selectedView !== "Detail"
                  ? "bg-panel text-primary border border-primary/20 shadow-[0_0_15px_rgba(193,59,42,0.1)]"
                  : "text-textSub hover:bg-panel/50 hover:text-textMain"
              }`}
            >
              <item.icon size={18} />
              <span className="text-sm font-medium">{item.name}</span>
            </button>
          ))}
        </div>

        <div className="p-6 border-t border-panel">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-2 h-2 bg-success rounded-full animate-pulse"></div>
            <span className="text-xs text-textSub uppercase tracking-wider">AI Intelligence Online</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded bg-panel border border-textSub/30 flex items-center justify-center text-secondary font-bold">
              {userInitials}
            </div>
            <div>
              <p className="text-sm font-medium">{userName}</p>
              <p className="text-xs text-textSub">2nd Year Eng.</p>
            </div>
          </div>
        </div>
      </nav>

      <main className="flex-1 relative overflow-y-auto scroll-smooth z-10">
        <header className="sticky top-0 z-20 bg-base/80 backdrop-blur-md border-b border-panel px-10 py-6 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-light tracking-wide">
              {selectedView === "Detail" ? "Opportunity Intelligence" : 
               activeTab === "Dashboard" ? `Good evening, ${userName.split(' ')[0]}` : 
               activeTab}
            </h1>
            <p className="text-sm text-textSub mt-1">
              {selectedView === "Detail" ? "Detailed analysis and verification" : 
               activeTab === "Dashboard" ? "Your personalized opportunity landscape" :
               `Managing your ${activeTab.toLowerCase()}`}
            </p>
          </div>
        </header>

        <div className="p-10">
          <AnimatePresence mode="wait">
            {renderContent()}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {drawerOpen === "trust" && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setDrawerOpen("none")}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
              />
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="fixed top-0 right-0 h-full w-[500px] bg-panel border-l border-secondary/30 z-50 p-8 shadow-2xl overflow-y-auto"
              >
                <div className="flex justify-between items-start mb-8">
                  <div>
                    <h2 className="text-2xl font-light text-textMain flex items-center gap-3">
                      <ShieldCheck className="text-secondary" size={28} /> Verification Protocol
                    </h2>
                    <p className="text-sm text-textSub mt-2">Data grounded by 3 independent sources.</p>
                  </div>
                  <button onClick={() => setDrawerOpen("none")} className="text-textSub hover:text-textMain">
                    <X size={24} />
                  </button>
                </div>

                <div className="border border-secondary/20 bg-secondary/5 p-6 rounded-lg mb-8 relative">
                  <div className="absolute top-4 right-4 text-xs text-secondary border border-secondary/30 px-2 py-1 rounded font-mono">
                    LAST CHECK: 18M AGO
                  </div>
                  <div className="text-5xl font-light text-secondary mb-2">{heroOpp?.trustScore ?? "–"}</div>
                  <div className="text-xs uppercase tracking-widest text-textSub">Overall Trust Score — Live from Backend</div>
                  
                  <div className="space-y-4 mt-6">
                    {Object.keys(trustBreakdown).length > 0 ? (
                      Object.entries(trustBreakdown).map(([key, val]) => (
                        <div key={key} className="flex justify-between items-center text-sm">
                          <span className="text-textSub capitalize">{key.replace(/_/g, ' ')}</span>
                          <span className="text-textMain font-mono">{Math.round(Number(val))}%</span>
                        </div>
                      ))
                    ) : (
                      <>
                        <div className="flex justify-between items-center text-sm"><span className="text-textSub">Source Credibility</span><span className="text-textMain font-mono">Loading…</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="text-textSub">Field Completeness</span><span className="text-textMain font-mono">Loading…</span></div>
                        <div className="flex justify-between items-center text-sm"><span className="text-textSub">Cross-source Agreement</span><span className="text-textMain font-mono">Loading…</span></div>
                      </>
                    )}
                  </div>
                </div>

                <h3 className="text-xs uppercase tracking-widest text-textSub mb-4 border-b border-base pb-2">Extracted Evidence</h3>
                
                <div className="space-y-4">
                  {[
                    { field: "Deadline", value: "12 Nov 2026", source: "Official Organizer Website", status: "Verified" },
                    { field: "Cost", value: "Free", source: "Devfolio API", status: "Verified" },
                    { field: "Format", value: "Online", source: "College Notice Board", status: "Verified" },
                  ].map((ev, i) => (
                    <div key={i} className="bg-base border border-panel rounded p-4">
                      <div className="flex justify-between mb-2">
                        <span className="text-sm font-medium text-textMain">{ev.field}</span>
                        <span className="text-xs text-success flex items-center gap-1"><CheckCircle2 size={12}/> {ev.status}</span>
                      </div>
                      <div className="text-lg text-textMain mb-3">{ev.value}</div>
                      <div className="text-xs text-textSub bg-panel inline-block px-2 py-1 rounded">
                        Source: {ev.source}
                      </div>
                    </div>
                  ))}
                  
                  <div className="bg-base border border-risk/30 rounded p-4 relative overflow-hidden">
                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-risk"></div>
                    <div className="flex justify-between mb-2 pl-2">
                      <span className="text-sm font-medium text-textMain">Stipend / Prize</span>
                      <span className="text-xs text-risk flex items-center gap-1"><AlertTriangle size={12}/> Not Stated</span>
                    </div>
                    <div className="text-sm text-textSub pl-2">No evidence found across 3 sources. AI has deliberately left this field blank to prevent hallucination.</div>
                  </div>
                </div>
              </motion.div>
            </>
          )}

          {drawerOpen === "roadmap" && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setDrawerOpen("none")}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
              />
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="fixed bottom-0 left-[10%] right-[10%] h-[80vh] bg-panel border-t border-x border-primary/30 z-50 p-10 rounded-t-2xl shadow-2xl overflow-y-auto"
              >
                <div className="flex justify-between items-start mb-10">
                  <div>
                    <h2 className="text-3xl font-light text-textMain flex items-center gap-3">

<Map className="text-primary" size={32} />
Readiness Roadmap
                    </h2>
                    <p className="text-sm text-textSub mt-2">Bridging the gap for: {selectedOpp?.title}</p>
                  </div>
                  <button onClick={() => setDrawerOpen("none")} className="text-textSub hover:text-textMain">
                    <X size={24} />
                  </button>
                </div>

                <div className="relative">
                  <div className="absolute left-6 top-10 bottom-10 w-0.5 bg-base border-l border-dashed border-textSub/30"></div>
                  
                  {isLoadingRoadmap && (
                    <div className="flex items-center gap-3 text-textSub py-8">
                      <Loader2 className="animate-spin" size={20} /> Generating your personalized roadmap…
                    </div>
                  )}

                  <div className="space-y-12">
                    {/* Entry node */}
                    <div className="relative flex gap-8 items-start">
                      <div className="w-12 h-12 rounded-full bg-success/20 border border-success flex items-center justify-center shrink-0 z-10">
                        <CheckCircle2 className="text-success" size={20} />
                      </div>
                      <div className="pt-2">
                        <h3 className="text-lg font-medium text-textMain">Current Profile</h3>
                        <p className="text-sm text-textSub mt-1">Skills confirmed from your profile.</p>
                      </div>
                    </div>

                    {/* Live roadmap steps from backend */}
                    {roadmapSteps.map((step: any, i: number) => (
                      <div key={i} className="relative flex gap-8 items-start">
                        <div className="w-12 h-12 rounded-full bg-base border border-primary flex items-center justify-center shrink-0 z-10 shadow-[0_0_15px_rgba(193,59,42,0.4)]">
                          <span className="text-primary font-bold">{i + 1}</span>
                        </div>
                        <div className="bg-base border border-panel rounded-lg p-6 flex-1">
                          <h3 className="text-lg font-medium text-primary">{step.title || step.skill || `Step ${i + 1}`}</h3>
                          {step.skill && <span className="text-xs bg-risk/10 border border-risk/20 text-risk px-2 py-0.5 rounded mb-2 inline-block">Gap: {step.skill}</span>}
                          <p className="text-sm text-textSub mt-2 mb-4">{step.description || ""}{step.estimated_hours ? ` ~${step.estimated_hours}h` : ""}</p>
                          {step.resource_url && (
                            <a href={step.resource_url} target="_blank" rel="noopener noreferrer" className="px-4 py-2 bg-panel border border-textSub/20 text-xs rounded hover:border-primary transition-colors inline-flex items-center gap-1">
                              <ExternalLink size={12} /> {step.learning_resource || "Open Resource"}
                            </a>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* Fallback if no steps loaded yet */}
                    {roadmapSteps.length === 0 && !isLoadingRoadmap && (
                      <div className="text-textSub text-sm">No skill gaps detected — you are ready for this opportunity!</div>
                    )}

                    {/* Target node */}
                    <div className="relative flex gap-8 items-start">
                      <div className="w-12 h-12 rounded-full bg-base border border-textSub flex items-center justify-center shrink-0 z-10 text-textSub">
                        <Target size={20} />
                      </div>
                      <div className="pt-2">
                        <h3 className="text-lg font-medium text-textMain">Target Opportunity</h3>
                        <p className="text-sm text-textSub mt-1">{heroOpp?.title ?? ""}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}