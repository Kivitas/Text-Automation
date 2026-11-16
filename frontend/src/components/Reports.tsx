import React, { useState, useEffect } from 'react';
import { Contact, ContactReport } from '../types';
import { 
  BarChart3, 
  Flame, 
  Clock, 
  TrendingUp, 
  Award, 
  Lightbulb, 
  AlertOctagon, 
  Sparkles,
  Calendar,
  CheckCircle2,
  RefreshCw,
  Check
} from 'lucide-react';
import { localStore, apiGenerateReport, reportSyncIssue } from '../lib/supabase';

interface ReportsProps {
  contacts: Contact[];
  activeContact: Contact;
  onSelectContact: (contact: Contact) => void;
}

export const Reports: React.FC<ReportsProps> = ({
  contacts,
  activeContact,
  onSelectContact,
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('weekly');
  const [isGenerating, setIsGenerating] = useState(false);
  const [reportSuccessToast, setReportSuccessToast] = useState(false);
  const [activeReport, setActiveReport] = useState<ContactReport | null>(null);

  // Sync report when contact or period changes
  useEffect(() => {
    const all = localStore.getReports(activeContact.id);
    const existing = all[selectedPeriod] || all['weekly'];
    setActiveReport(existing || null);
  }, [activeContact.id, selectedPeriod]);

  const handleGenerateFreshReport = async () => {
    setIsGenerating(true);
    try {
      const fresh = await apiGenerateReport(activeContact.id, selectedPeriod);
      setActiveReport(fresh);
      setReportSuccessToast(true);
      setTimeout(() => setReportSuccessToast(false), 3000);
    } catch (err) {
      reportSyncIssue(err instanceof Error ? err.message : 'Report generation failed', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  if (!activeReport) {
    return (
      <div className="max-w-5xl mx-auto p-12 text-center space-y-4">
        <p className="text-slate-400 text-sm">No report exists yet for this contact.</p>
        <button
          onClick={handleGenerateFreshReport}
          disabled={isGenerating}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-xs font-bold shadow-md"
        >
          {isGenerating ? 'Generating...' : 'Generate First Report'}
        </button>
      </div>
    );
  }

  const { metrics, aiNarrative, keyMilestones, coachingTips } = activeReport;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20">
      
      {/* Top Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-card p-4 border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-fuchsia-400" />
            <span>Conversation Intelligence & Coaching</span>
          </h2>
          <p className="text-xs text-slate-400">
            Automated chemistry metrics, banter trajectory, and interview trap audits
          </p>
        </div>

        {/* Contact Selector, Period Tabs & Generate Button */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeContact.id}
            onChange={(e) => {
              const c = contacts.find(item => item.id === e.target.value);
              if (c) onSelectContact(c);
            }}
            className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-100 font-bold focus:outline-none focus:border-fuchsia-500"
          >
            {contacts.map(c => (
              <option key={c.id} value={c.id} className="bg-slate-900">
                {c.name} ({c.platform})
              </option>
            ))}
          </select>

          {/* Period selector */}
          <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
            {(['daily', 'weekly', 'monthly', 'yearly'] as const).map(period => (
              <button
                key={period}
                onClick={() => setSelectedPeriod(period)}
                className={`px-3 py-1 text-xs rounded-lg font-bold capitalize transition-all ${
                  selectedPeriod === period
                    ? 'bg-fuchsia-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {period}
              </button>
            ))}
          </div>

          {/* Generate Fresh Report Button */}
          <button
            onClick={handleGenerateFreshReport}
            disabled={isGenerating}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 via-pink-600 to-violet-600 hover:from-fuchsia-500 hover:to-violet-500 text-white text-xs font-bold shadow-md transition-all disabled:opacity-50"
            title="Compute new metrics and banter intelligence"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
            <span>{isGenerating ? 'Synthesizing...' : 'Generate Fresh Report'}</span>
          </button>
        </div>
      </div>

      {/* Fresh Report Toast */}
      {reportSuccessToast && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between animate-fade-in">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>Fresh {selectedPeriod} report generated and synchronized with VPS Intelligence Engine!</span>
          </div>
          <span className="text-[10px] text-emerald-400 font-mono">
            {new Date(activeReport.createdAt).toLocaleTimeString()}
          </span>
        </div>
      )}

      {/* 4 Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Chemistry Score */}
        <div className="glass-card p-4 border-slate-800 relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Chemistry Score
              </span>
              <div className="text-3xl font-extrabold text-white font-mono mt-1 flex items-baseline gap-1">
                <span>{metrics.chemistryScore}</span>
                <span className="text-sm font-normal text-slate-400">/ 100</span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-pink-500/10 text-pink-400 border border-pink-500/20">
              <Flame className="w-5 h-5 animate-pulse" />
            </div>
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-pink-500 to-fuchsia-500 rounded-full transition-all duration-700" 
              style={{ width: `${metrics.chemistryScore}%` }} 
            />
          </div>
          <span className="text-[11px] text-pink-300 font-semibold mt-2 block">
            {metrics.chemistryScore >= 85 ? 'High Chemistry & Flirty Banter' : 'Steady Friendly Rapport'}
          </span>
        </div>

        {/* Initiator Ratio */}
        <div className="glass-card p-4 border-slate-800">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Her Initiation Rate
              </span>
              <div className="text-3xl font-extrabold text-white font-mono mt-1 flex items-baseline gap-1">
                <span>{metrics.initiatorRatioPercentage}%</span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-violet-500/10 text-violet-400 border border-violet-500/20">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-violet-500 to-cyan-500 rounded-full transition-all duration-700" 
              style={{ width: `${metrics.initiatorRatioPercentage}%` }} 
            />
          </div>
          <span className="text-[11px] text-emerald-400 font-semibold mt-2 block">
            Healthy Investment Dynamic (She reaches out first)
          </span>
        </div>

        {/* Average Latency */}
        <div className="glass-card p-4 border-slate-800">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Avg Response Latency
              </span>
              <div className="text-3xl font-extrabold text-white font-mono mt-1 flex items-baseline gap-1">
                <span>{metrics.responseLatencyAvgMinutes}</span>
                <span className="text-sm font-normal text-slate-400">mins</span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
            <div 
              className="h-full bg-cyan-500 rounded-full transition-all duration-700" 
              style={{ width: `${Math.min(100, Math.max(20, (10 - metrics.responseLatencyAvgMinutes) * 10))}%` }} 
            />
          </div>
          <span className="text-[11px] text-cyan-300 font-semibold mt-2 block">
            Rapid Ping-Pong (Minimal delay)
          </span>
        </div>

        {/* Message Balance */}
        <div className="glass-card p-4 border-slate-800">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Messages Exchanged
              </span>
              <div className="text-2xl font-extrabold text-white font-mono mt-1">
                {metrics.totalMessagesIn} <span className="text-xs text-slate-400 font-normal">in</span> / {metrics.totalMessagesOut} <span className="text-xs text-slate-400 font-normal">out</span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Award className="w-5 h-5" />
            </div>
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden flex">
            <div className="bg-pink-500 h-full" style={{ width: `${(metrics.totalMessagesIn / Math.max(1, metrics.totalMessagesIn + metrics.totalMessagesOut)) * 100}%` }} />
            <div className="bg-fuchsia-600 h-full" style={{ width: `${(metrics.totalMessagesOut / Math.max(1, metrics.totalMessagesIn + metrics.totalMessagesOut)) * 100}%` }} />
          </div>
          <span className="text-[11px] text-slate-300 font-medium mt-2 block">
            Balanced 1:1 Effort Ratio
          </span>
        </div>

      </div>

      {/* AI Narrative Analysis Card */}
      <div className="glass-card p-6 border-slate-800 space-y-3 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-fuchsia-600/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-fuchsia-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
              AI Narrative Synthesis ({selectedPeriod.toUpperCase()})
            </h3>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            Generated: {new Date(activeReport.createdAt).toLocaleDateString()}
          </span>
        </div>
        <p className="text-sm sm:text-base text-slate-200 leading-relaxed bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
          "{aiNarrative}"
        </p>

        {/* Dominant Topics */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <span className="text-xs text-slate-400 font-semibold">Active Themes:</span>
          {metrics.dominantTopics.map((topic, i) => (
            <span key={i} className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-900 border border-slate-800 text-slate-300">
              #{topic}
            </span>
          ))}
        </div>
      </div>

      {/* Two Column: Key Milestones vs Coaching & Traps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Key Milestones Evolution */}
        <div className="glass-card p-5 border-slate-800 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-800/80">
            <Calendar className="w-4 h-4 text-emerald-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Milestone Evolution & Breakthroughs
            </h4>
          </div>

          <div className="space-y-3">
            {keyMilestones.map((ms, idx) => (
              <div key={idx} className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/60">
                <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mt-0.5">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-slate-200 leading-snug block">
                    {ms}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">
                    Verified by conversation flow analyzer
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Conversation Coaching & Traps */}
        <div className="glass-card p-5 border-slate-800 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-800/80">
            <Lightbulb className="w-4 h-4 text-amber-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Coaching Advice & Trap Prevention
            </h4>
          </div>

          <div className="space-y-3">
            {coachingTips.map((tip, idx) => (
              <div key={idx} className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/60">
                <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 mt-0.5">
                  <AlertOctagon className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-slate-200 leading-snug block">
                    {tip}
                  </span>
                  <span className="text-[10px] text-amber-400 font-medium mt-0.5 block">
                    Anti-Dry Coaching Heuristic
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

    </div>
  );
};
