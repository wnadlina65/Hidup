/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Calendar as CalendarIcon, 
  Tag as TagIcon, 
  Trash2, 
  ChevronLeft, 
  ChevronRight,
  X,
  Edit2,
  Sun,
  Moon,
  SortAsc,
  ArrowUpDown,
  LogOut,
  LogIn,
  Filter,
  RefreshCcw,
} from 'lucide-react';
import { format, parseISO, compareAsc, isWithinInterval, startOfDay, endOfDay } from 'date-fns';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { onAuthStateChanged, User } from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp,
  Timestamp,
  getDocFromServer
} from 'firebase/firestore';
import { db, auth, signIn, logOut } from './lib/firebase';

// Helper for tailwind class merging
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface JournalEntry {
  id: string;
  title: string;
  content: string;
  date: string;
  tags: string[];
  userId: string;
  createdAt: any;
  updatedAt: any;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [currentEntry, setCurrentEntry] = useState<Partial<JournalEntry> | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'date' | 'title' | 'tags'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('theme') === 'dark' || 
        (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    return false;
  });

  // Toggle Theme
  useEffect(() => {
    const root = window.document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDark]);

  // Auth and Connections
  useEffect(() => {
    // CRITICAL: Test connection on boot
    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    };
    testConnection();

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Fetch entries (Real-time)
  useEffect(() => {
    if (!user) {
      setEntries([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const q = query(
      collection(db, 'entries'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as JournalEntry[];
      setEntries(data);
      setIsLoading(false);
    }, (error) => {
      console.error('Firestore subscription error:', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  const saveEntry = async () => {
    if (!currentEntry || !user) return;

    try {
      if (currentEntry.id) {
        const entryRef = doc(db, 'entries', currentEntry.id);
        await updateDoc(entryRef, {
          title: currentEntry.title || "Untitled",
          content: currentEntry.content || "",
          date: currentEntry.date || format(new Date(), 'yyyy-MM-dd'),
          tags: currentEntry.tags || [],
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'entries'), {
          title: currentEntry.title || "Untitled",
          content: currentEntry.content || "",
          date: currentEntry.date || format(new Date(), 'yyyy-MM-dd'),
          tags: currentEntry.tags || [],
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setIsEditing(false);
      setCurrentEntry(null);
    } catch (err) {
      console.error('Failed to save entry:', err);
    }
  };

  const deleteEntry = async (id: string) => {
    if (!confirm('Are you sure you want to delete this entry?')) return;
    try {
      await deleteDoc(doc(db, 'entries', id));
    } catch (err) {
      console.error('Failed to delete entry:', err);
    }
  };

  const allTags = useMemo(() => {
    const tags = new Set<string>();
    entries.forEach(e => e.tags.forEach(t => tags.add(t)));
    return Array.from(tags).sort();
  }, [entries]);

  const filteredEntries = useMemo(() => {
    return entries
      .filter(entry => {
        const matchesSearch = 
          entry.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
          entry.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
          entry.tags.some(t => t.toLowerCase().includes(searchQuery.toLowerCase()));
        
        const matchesTags = selectedTags.length === 0 || selectedTags.every(tag => entry.tags.includes(tag));

        let matchesDate = true;
        if (startDate || endDate) {
          const entryDate = parseISO(entry.date);
          const start = startDate ? startOfDay(parseISO(startDate)) : null;
          const end = endDate ? endOfDay(parseISO(endDate)) : null;

          if (start && end) {
            matchesDate = isWithinInterval(entryDate, { start, end });
          } else if (start) {
            matchesDate = entryDate >= start;
          } else if (end) {
            matchesDate = entryDate <= end;
          }
        }
        
        return matchesSearch && matchesTags && matchesDate;
      })
      .sort((a, b) => {
        let comparison = 0;
        
        if (sortBy === 'date') {
          comparison = compareAsc(parseISO(a.date), parseISO(b.date));
        } else if (sortBy === 'title') {
          comparison = (a.title || '').localeCompare(b.title || '');
        } else if (sortBy === 'tags') {
          comparison = (a.tags[0] || '').localeCompare(b.tags[0] || '');
        }

        return sortOrder === 'desc' ? -comparison : comparison;
      });
  }, [entries, searchQuery, selectedTag, sortBy, sortOrder]);

  const startNewEntry = () => {
    setCurrentEntry({
      title: '',
      content: '',
      date: format(new Date(), 'yyyy-MM-dd'),
      tags: []
    });
    setIsEditing(true);
  };

  const openEditEntry = (entry: JournalEntry) => {
    setCurrentEntry(entry);
    setIsEditing(true);
  };

  const toggleTag = (tag: string) => {
    setSelectedTags(prev => 
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const clearFilters = () => {
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
    setSelectedTags([]);
  };

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-card flex flex-col items-center justify-center p-6 text-center">
        <div className="w-12 h-12 border-4 border-verdant-green border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-theme opacity-60 font-serif italic text-xl">Opening your journal...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen font-sans text-theme">
      {/* Header */}
      <header className="bg-card border-b border-theme sticky top-0 z-30 shadow-sm transition-colors duration-300">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center">
            <h1 className="text-2xl font-serif font-bold tracking-tight text-theme">
              Hidup
            </h1>
          </div>
          
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsDark(!isDark)}
              className="p-2 text-gray-500 hover:text-verdant-blue bg-gray-100 dark:bg-verdant-accent/20 rounded-lg transition-all"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            {user && (
              <button
                onClick={logOut}
                className="p-2 text-gray-400 hover:text-red-500 rounded-lg transition-all"
                title="Logout"
              >
                <LogOut size={20} />
              </button>
            )}
          </div>
        </div>
      </header>

      {!user ? (
        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center min-h-[80vh]">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="max-w-md w-full bg-card p-12 rounded-[2.5rem] border border-theme shadow-2xl relative overflow-hidden"
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-verdant-green" />
            <div className="w-20 h-20 bg-verdant-accent/30 rounded-3xl flex items-center justify-center mx-auto mb-8 text-verdant-green shadow-inner">
              <CalendarIcon size={40} />
            </div>
            
            <h2 className="text-4xl font-serif font-bold text-theme mb-4 tracking-tight">Your story, securely kept.</h2>
            <p className="text-theme opacity-60 mb-10 leading-relaxed">
              Sign in to Hidup to start your collection of memories. Your thoughts are private and synced across all your devices.
            </p>

            <button
              onClick={signIn}
              className="w-full flex items-center justify-center gap-4 px-8 py-4 bg-verdant-blue text-white rounded-2xl font-bold hover:bg-verdant-blue/90 transition-all shadow-xl shadow-verdant-blue/20 group"
            >
              <LogIn size={20} className="group-hover:translate-x-1 transition-transform" />
              Sign in with Google
            </button>

            <div className="mt-8 pt-6 border-t border-theme border-dashed">
              <p className="text-[10px] text-theme opacity-40 uppercase tracking-[0.2em] font-bold">
                Protected by Google Cloud
              </p>
            </div>
          </motion.div>
        </main>
      ) : (
        <main className="max-w-5xl mx-auto px-6 py-8 flex flex-col md:flex-row gap-8">
        {/* Sidebar */}
        <aside className="w-full md:w-64 space-y-8">
          {/* Search & Filters */}
          <div className="space-y-4">
            <div className="relative group">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-verdant-green transition-colors" size={18} />
              <input 
                type="text" 
                placeholder="Search entries..."
                className="w-full pl-10 pr-12 py-2.5 bg-card border border-theme rounded-xl focus:outline-none focus:ring-2 focus:ring-verdant-green/20 focus:border-verdant-green transition-all text-sm text-theme placeholder:text-theme/30"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button 
                onClick={() => setShowAdvanced(!showAdvanced)}
                className={cn(
                  "absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg transition-all",
                  showAdvanced 
                    ? "bg-verdant-accent text-verdant-blue shadow-inner" 
                    : "text-gray-400 hover:text-verdant-blue hover:bg-verdant-accent/30"
                )}
                title="Advanced filters"
              >
                <Filter size={16} />
                {(startDate || endDate || selectedTags.length > 0) && (
                  <span className="absolute top-1 right-1 w-2 h-2 bg-verdant-green rounded-full border-2 border-white dark:border-gray-900 animate-pulse" />
                )}
              </button>
            </div>

            <AnimatePresence>
              {showAdvanced && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden space-y-4"
                >
                  <div className="space-y-3 p-4 bg-verdant-accent/10 rounded-2xl border border-verdant-blue/5">
                    <div>
                      <label className="text-[10px] font-bold text-theme opacity-40 uppercase tracking-widest block mb-2">Date Range</label>
                      <div className="grid grid-cols-2 gap-2">
                        <input 
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="w-full px-2 py-1.5 bg-card border border-theme rounded-lg text-[11px] focus:ring-1 focus:ring-verdant-green/30 outline-none"
                        />
                        <input 
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className="w-full px-2 py-1.5 bg-card border border-theme rounded-lg text-[11px] focus:ring-1 focus:ring-verdant-green/30 outline-none"
                        />
                      </div>
                    </div>

                    {(searchQuery || startDate || endDate || selectedTags.length > 0) && (
                      <button 
                        onClick={clearFilters}
                        className="w-full py-2 flex items-center justify-center gap-2 text-[10px] font-bold text-red-500 hover:text-red-600 transition-colors border-t border-theme border-dashed mt-2"
                      >
                        <RefreshCcw size={12} />
                        Clear All Filters
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Sorting */}
          <div>
            <h3 className="text-xs font-semibold text-theme opacity-60 uppercase tracking-wider mb-4 flex items-center gap-2">
              <ArrowUpDown size={14} />
              Sort By
            </h3>
            <div className="flex flex-col gap-2">
              <div className="flex bg-card border border-theme rounded-xl p-1 shadow-sm">
                {(['date', 'title', 'tags'] as const).map((type) => (
                  <button
                    key={type}
                    onClick={() => setSortBy(type)}
                    className={cn(
                      "flex-1 py-1.5 text-xs font-medium rounded-lg transition-all capitalize",
                      sortBy === type 
                        ? "bg-verdant-accent text-verdant-blue shadow-sm" 
                        : "text-gray-500 hover:text-theme"
                    )}
                  >
                    {type}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                className="flex items-center justify-center gap-2 py-2 text-xs font-medium text-verdant-blue bg-verdant-accent/20 hover:bg-verdant-accent/40 rounded-xl border border-verdant-blue/10 transition-all"
              >
                <SortAsc size={14} className={cn("transition-transform", sortOrder === 'desc' && "rotate-180")} />
                {sortOrder === 'asc' ? 'Ascending' : 'Descending'}
              </button>
            </div>
          </div>

          {/* Tags Cloud */}
          <div>
            <h3 className="text-xs font-semibold text-theme opacity-60 uppercase tracking-wider mb-4 flex items-center gap-2">
              <TagIcon size={14} />
              Refine by Tags
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedTags([])}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium transition-all",
                  selectedTags.length === 0
                    ? "bg-verdant-green text-white shadow-md shadow-verdant-green/20" 
                    : "bg-gray-100 dark:bg-verdant-accent/20 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-verdant-accent/30"
                )}
              >
                All
              </button>
              {allTags.map(tag => (
                <button
                  key={tag}
                  onClick={() => toggleTag(tag)}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5",
                    selectedTags.includes(tag)
                      ? "bg-verdant-blue text-white shadow-md shadow-verdant-blue/20"
                      : "bg-gray-100 dark:bg-verdant-accent/20 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-verdant-accent/30"
                  )}
                >
                  <span className="opacity-60">#</span>
                  {tag}
                </button>
              ))}
              {allTags.length === 0 && (
                <p className="text-xs text-gray-400 italic">No tags yet</p>
              )}
            </div>
          </div>
        </aside>

        {/* Entries List */}
        <section className="flex-1 space-y-6">
          {isLoading ? (
            <div className="py-20 text-center">
              <div className="inline-block w-8 h-8 border-2 border-verdant-green border-t-transparent rounded-full animate-spin"></div>
              <p className="mt-4 text-theme opacity-60 font-medium">Gathering your thoughts...</p>
            </div>
          ) : filteredEntries.length > 0 ? (
            <div className="space-y-6">
              {filteredEntries.map((entry) => (
                <motion.article 
                  key={entry.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  onClick={() => openEditEntry(entry)}
                  className="bg-card border border-theme rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group relative overflow-hidden cursor-pointer"
                >
                  <div className="absolute top-0 left-0 w-1 h-full bg-verdant-green/20 group-hover:bg-verdant-green transition-colors" />
                  
                  <div className="flex justify-between items-start mb-6">
                    <div>
                      <div className="flex items-center gap-3 text-sm text-theme opacity-80 mb-2 font-mono font-medium">
                        <CalendarIcon size={16} className="text-verdant-green" />
                        {format(parseISO(entry.date), 'EEEE, MMMM d, yyyy')}
                      </div>
                      <h2 className="text-3xl font-serif font-bold text-theme transition-colors leading-tight tracking-tight">
                        {entry.title || 'Untitled Entry'}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                       {/* Buttons container */}
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditEntry(entry);
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-verdant-blue bg-verdant-accent/50 dark:bg-verdant-accent/20 hover:bg-verdant-accent rounded-lg transition-colors border border-verdant-blue/10"
                        title="Edit"
                      >
                        <Edit2 size={14} />
                        <span>Edit</span>
                      </button>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteEntry(entry.id);
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/10 hover:bg-red-100 rounded-lg transition-colors border border-red-200 dark:border-red-900/20"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-theme opacity-70 line-clamp-2 mb-4 leading-relaxed whitespace-pre-wrap italic">
                    {entry.content}
                  </p>

                  <div className="flex items-center justify-between mb-4">
                    <span 
                      className="text-sm font-semibold text-verdant-green hover:underline flex items-center gap-1"
                    >
                      Read More
                      <ChevronRight size={16} />
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-auto">
                    {entry.tags.map(tag => (
                      <span 
                        key={tag}
                        className="px-2 py-0.5 bg-verdant-accent/50 dark:bg-verdant-accent/10 text-verdant-blue dark:text-verdant-blue text-[10px] font-bold uppercase tracking-wider rounded border border-verdant-blue/10"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </motion.article>
              ))}
            </div>
          ) : (
            <div className="py-20 text-center bg-card rounded-3xl border border-dashed border-theme">
              <div className="w-16 h-16 bg-gray-50 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-300 dark:text-gray-600">
                <Search size={32} />
              </div>
              <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100">No entries found</h3>
              <p className="text-gray-500 dark:text-gray-400 px-6 mt-1">
                {searchQuery || startDate || endDate || selectedTags.length > 0 
                  ? "Try adjusting your search or filters to find what you're looking for." 
                  : "Every journey begins with a single word. Start your collection today."}
              </p>
              {!searchQuery && !startDate && !endDate && selectedTags.length === 0 && (
                <button 
                  onClick={startNewEntry}
                  className="mt-6 text-verdant-green font-semibold hover:underline"
                >
                  Write your first entry &rarr;
                </button>
              )}
            </div>
          )}
        </section>
      </main>
      )}

      {/* Floating Action Button */}
      {user && (
        <motion.button
          onClick={startNewEntry}
          initial={false}
          className="fixed bottom-8 right-8 z-40 bg-verdant-blue text-white h-14 rounded-full shadow-2xl shadow-verdant-blue/40 flex items-center justify-center group transition-all duration-300 hover:w-44 w-14 overflow-hidden"
          id="floating-new-entry-btn"
        >
          <div className="flex items-center justify-center w-full px-4 gap-3">
            <Plus size={24} className="flex-shrink-0" />
            <span className="whitespace-nowrap font-bold text-sm opacity-0 w-0 group-hover:opacity-100 group-hover:w-auto transition-all duration-300 overflow-hidden">
              New Entry
            </span>
          </div>
        </motion.button>
      )}

      {/* Entry Modal */}
      <AnimatePresence>
        {isEditing && currentEntry && (
          <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsEditing(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-card w-full max-w-2xl rounded-3xl shadow-2xl relative z-10 overflow-hidden flex flex-col max-h-[90vh] border border-theme"
            >
              <div className="px-8 py-6 border-b border-theme flex items-center justify-between bg-verdant-accent/5 dark:bg-verdant-accent/5">
                <div className="flex items-center gap-4">
                  <input 
                    type="date" 
                    className="text-sm font-mono text-verdant-green bg-transparent border-none p-0 focus:ring-0 cursor-pointer"
                    value={currentEntry.date}
                    onChange={(e) => setCurrentEntry({ ...currentEntry, date: e.target.value })}
                  />
                </div>
                <button 
                  onClick={() => setIsEditing(false)}
                  className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-8 flex-1 overflow-y-auto space-y-6">
                <input 
                  type="text" 
                  placeholder="Give it a title..."
                  className="w-full text-4xl font-serif font-bold text-theme placeholder:text-gray-200 dark:placeholder:text-gray-700 border-none p-0 focus:ring-0 bg-transparent"
                  value={currentEntry.title}
                  onChange={(e) => setCurrentEntry({ ...currentEntry, title: e.target.value })}
                />

                <textarea 
                  placeholder="What's on your mind today?"
                  className="w-full text-lg text-theme placeholder:text-gray-300 dark:placeholder:text-gray-600 border-none p-0 focus:ring-0 min-h-[300px] resize-none leading-relaxed bg-transparent"
                  value={currentEntry.content}
                  onChange={(e) => setCurrentEntry({ ...currentEntry, content: e.target.value })}
                />

                <div className="pt-6 border-t border-theme">
                  <div className="flex items-center gap-2 mb-3 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    <TagIcon size={12} />
                    Tags
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    {currentEntry.tags?.map(tag => (
                      <span 
                        key={tag}
                        className="px-3 py-1 bg-verdant-accent text-verdant-blue text-xs font-medium rounded-lg flex items-center gap-1.5"
                      >
                        {tag}
                        <button 
                          onClick={() => setCurrentEntry({
                            ...currentEntry,
                            tags: currentEntry.tags?.filter(t => t !== tag)
                          })}
                          className="hover:text-red-500"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                    <input 
                      type="text" 
                      placeholder="Add tag and press Enter"
                      className="text-xs bg-gray-50 dark:bg-gray-800 text-theme border-none rounded-lg px-3 py-1 focus:ring-1 focus:ring-verdant-green/20"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const val = (e.target as HTMLInputElement).value.trim();
                          if (val && !currentEntry.tags?.includes(val)) {
                            setCurrentEntry({
                              ...currentEntry,
                              tags: [...(currentEntry.tags || []), val]
                            });
                            (e.target as HTMLInputElement).value = '';
                          }
                        }
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="px-8 py-6 bg-gray-50/50 dark:bg-gray-800/20 border-t border-theme flex justify-end gap-3">
                <button 
                  onClick={() => setIsEditing(false)}
                  className="px-6 py-2.5 text-sm font-semibold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
                >
                  Discard
                </button>
                <button 
                  onClick={saveEntry}
                  className="px-8 py-2.5 bg-verdant-green text-white text-sm font-semibold rounded-xl hover:bg-verdant-green/90 transition-all shadow-lg shadow-verdant-green/20"
                >
                  Save Entry
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <footer className="max-w-5xl mx-auto px-6 py-12 border-t border-theme text-center">
        <p className="text-sm text-gray-400 font-mono">
          &mdash; Hidup &middot; {new Date().getFullYear()} &mdash;
        </p>
      </footer>
    </div>
  );
}
