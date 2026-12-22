import { whatsappShareUrl } from '../utils/driveCommands';
import { rankFiles } from '../utils/driveSearch';
import { shareSelection } from '../utils/shareSelection';
import { shareDraft } from '../utils/shareDraft';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowUpDown, Check, ChevronDown, ChevronRight,
  Copy, Download, Ellipsis, File, FileImage, FileSpreadsheet, FileText,
  Filter, FolderPlus, Grid2X2, HardDrive, LayoutGrid, List, LoaderCircle,
  Mail, MessageCircle, MoveRight, Pencil, Plus, Search, Share2, Star, Trash2, Upload, X
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../api/client';
import { downloadFile, searchFiles, analyzeFile } from '../api/files';
import {
  driveKeys, foldersApi, sharesApi, trashApi,
  useActivity, useContents, useDuplicates, useFilesPage, useResourceActions, useShared, useTrash
} from '../hooks/useDrive';
import { EmptyState, FileIcon, PreviewDialog, Skeleton, StarMark, Dialog } from '../components/UI';
import DocumentWorkbench from '../components/DocumentWorkbench';
import { formatBytes, formatDate, fileKind } from '../utils/format';

const headings = {
  '/drive': ['My Drive', 'Your personal space for everything you want to keep.'],
  '/starred': ['Starred', 'The things you reach for most, all in one place.'],
  '/recent': ['Recent', 'Pick up where you left off.'],
  '/trash': ['Trash', 'Items in trash are permanently deleted after 30 days.'],
  '/shared-with-me': ['Shared with me', 'Files and folders people have shared with you.'],
  '/ai-search': ['AI file search', 'Search names and document content with ranked local results.'],
  '/duplicates': ['Duplicate detection', 'Find repeated files and recover wasted storage.'],
  '/activity': ['Activity', 'Review recent file downloads and access.']
};

export default function DrivePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { folderId } = useParams();
  const { view, changeView, onUpload, drive } = useOutletContext();
  const path = location.pathname;
  const isDrive = path.startsWith('/drive');
  const isTrash = path === '/trash';
  const isShared = path === '/shared-with-me';
  const isAI = path === '/ai-search';
  const isDuplicates = path === '/duplicates';
  const isActivity = path === '/activity';
  const searchMode = path === '/search' || isAI;
  const page = searchMode ? 'search' : isTrash ? 'trash' : isShared ? 'shared' : isDuplicates ? 'duplicates' : isActivity ? 'activity' : isAI ? 'ai-search' : path.slice(1) || 'drive';
  const parentData = location.state?.breadcrumbs || [];
  const [sort, setSort] = useState(isAI ? 'relevance' : 'name');
  useEffect(() => setSort(isAI ? 'relevance' : 'name'), [isAI]);
  const [selected, setSelected] = useState([]);
  const [activeDialog, setActiveDialog] = useState('');
  const [activeItem, setActiveItem] = useState(null);
  const [previewItem, setPreviewItem] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState({ type: '', from: '', to: '' });
  const queryClient = useQueryClient();
  const actions = useResourceActions();
  const queryParams = new URLSearchParams(location.search);
  const searchText = queryParams.get('q') || '';

  useEffect(() => {
    setSelected([]);
  }, [path, location.search]);

  const contentsQuery = useContents(folderId, isDrive);
  const pageFiles = useFilesPage(page, folderId);
  const trashQuery = useTrash(isTrash);
  const sharedQuery = useShared(isShared);
  const duplicatesQuery = useDuplicates(isDuplicates);
  const activityQuery = useActivity(isActivity);
  const includeFolders = path === '/search' && Boolean(searchText.trim()) && !filters.type && !filters.from && !filters.to;
  const folderNames = useQuery({
    queryKey: ['drive', 'folder-names'],
    queryFn: foldersApi.navigationFolders,
    enabled: includeFolders
  });
  const searchPages = useInfiniteQuery({
    queryKey: ['drive', 'search-pages', isAI ? 'summary' : 'prefix', isAI ? Boolean(searchText.trim()) : searchText, filters],
    queryFn: ({ pageParam }) => searchFiles({
      name: isAI ? undefined : searchText || undefined,
      from: filters.from ? new Date(`${filters.from}T00:00:00`).toISOString() : undefined,
      to: filters.to ? new Date(`${filters.to}T23:59:59.999`).toISOString() : undefined,
      cursor: pageParam || undefined,
      limit: isAI ? 100 : 30
    }),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.hasMore ? lastPage.nextCursor : undefined,
    enabled: searchMode && Boolean(searchText.trim() || filters.type || filters.from || filters.to)
  });

  const currentQuery = isDrive ? contentsQuery : isTrash ? trashQuery : isShared ? sharedQuery : isDuplicates ? duplicatesQuery : isActivity ? activityQuery : searchMode ? searchPages : pageFiles;
  const loading = searchMode ? searchPages.isLoading || (includeFolders && folderNames.isLoading) : currentQuery.isLoading;
  const error = searchMode ? searchPages.error : currentQuery.error;
  const rawItems = useMemo(() => {
    if (isDrive) {
      return [...(contentsQuery.data?.folders || []).map((item) => ({ ...item, type: 'folder' })),
        ...(contentsQuery.data?.files || []).map((item) => ({ ...item, type: 'file' }))];
    }
    if (isTrash) {
      return [...(trashQuery.data?.folders || []).map((item) => ({ ...item, type: 'folder' })),
        ...(trashQuery.data?.files || []).map((item) => ({ ...item, type: 'file' }))];
    }
    if (isShared) {
      return (sharedQuery.data || []).map(({ share, resource }) => ({
        ...resource,
        type: share.resourceType,
        share,
        permission: share.permission
      }));
    }
    if (isDuplicates) {
      return (duplicatesQuery.data || []).flatMap((group) =>
        group.files.map((item) => ({ ...item, type: 'file', duplicateGroup: group, wastedBytes: group.wastedBytes }))
      );
    }
    if (searchMode) {
      const prefix = searchText.trim().toLocaleLowerCase('en');
      const folders = includeFolders ? (folderNames.data || [])
        .filter(folder => folder.name.toLocaleLowerCase('en').startsWith(prefix))
        .map(folder => ({ ...folder, type: 'folder' })) : [];
      const files = searchPages.data?.pages.flatMap(result => result.items.map(item => ({ ...item, type: 'file' }))) || [];
      return isAI ? rankFiles(files, searchText) : [...folders, ...files];
    }
    const data = pageFiles.data;
    return (Array.isArray(data) ? data : []).map((item) => ({ ...item, type: 'file' }));
  }, [isDrive, isTrash, isShared, isDuplicates, searchMode, contentsQuery.data, trashQuery.data, sharedQuery.data, duplicatesQuery.data, searchPages.data, pageFiles.data, includeFolders, folderNames.data, searchText, isAI]);
  const items = useMemo(() => {
    const result = rawItems.filter((item) => {
      if (filters.type && searchMode) {
        const type = filters.type;
        if (type === 'image' || type === 'video' || type === 'audio') return item.mimeType?.startsWith(`${type}/`);
        if (type === 'document') return ['pdf', 'text', 'document'].includes(fileKind(item.mimeType, item.name));
        if (type === 'other') return ['file', 'archive', 'sheet', 'slides'].includes(fileKind(item.mimeType, item.name));
      }
      return true;
    });
    if (sort === 'relevance') return result;
    const direction = sort === 'name' ? 1 : -1;
    return result.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      if (sort === 'size') return ((a.size || 0) - (b.size || 0)) * direction;
      if (sort === 'date') return (new Date(a.updatedAt || a.createdAt || 0) - new Date(b.updatedAt || b.createdAt || 0)) * direction;
      return String(a.name || '').localeCompare(String(b.name || '')) * direction;
    });
  }, [rawItems, sort, filters.type, searchMode]);
  const isEmpty = !loading && !error && items.length === 0;
  const title = isAI ? headings[path][0] : searchMode ? 'Search results' : isDrive && folderId ? (items[0]?.parentName || parentData.at(-1)?.name || 'Folder') : headings[path]?.[0] || 'My Drive';
  const subtitle = isAI ? 'Search file names and saved summaries. Load more to search older files.' : searchMode ? `Showing matches for “${searchText}”` : isDrive && folderId ? 'Files and folders inside this location.' : headings[path]?.[1] || headings['/drive'][1];
  const crumbs = isDrive ? [{ name: 'My Drive', href: '/drive' }, ...parentData.filter((crumb) => crumb.id !== folderId).map((crumb) => ({ name: crumb.name, href: `/drive/folder/${crumb.id}` })), ...(folderId ? [{ name: parentData.at(-1)?.id === folderId ? parentData.at(-1).name : 'Current folder', href: null }] : [])] : [];

  const invalidateAll = () => queryClient.invalidateQueries({ queryKey: driveKeys.all });
  const notifyMutation = async (label, work) => {
    try {
      await work();
      toast.success(label);
      setActiveDialog('');
      setActiveItem(null);
      setSelected([]);
      await invalidateAll();
    } catch (cause) {
      toast.error(getErrorMessage(cause));
    }
  };

  const download = async (item) => {
    try {
      const blob = await downloadFile(item.id);
      saveBlob(blob, item.name);
      toast.success('Download started');
    } catch (cause) { toast.error(getErrorMessage(cause)); }
  };

  const openFolder = (item) => {
    const next = [...parentData, { id: item.id, name: item.name }];
    navigate(`/drive/folder/${item.id}`, { state: { breadcrumbs: next } });
  };

  const runItemAction = (action, item) => {
    setActiveItem(item);
    if (action === 'open') {
      if (item.type === 'folder') openFolder(item);
      else setPreviewItem(item);
    } else if (action === 'preview') setPreviewItem(item);
    else if (action === 'download') download(item);
    else if (action === 'summarize') {
      setActiveDialog('summary');
    }
    else if (action === 'rename') setActiveDialog('rename');
    else if (action === 'move') setActiveDialog('move');
    else if (action === 'copy') setActiveDialog('copy');
    else if (action === 'star') {
      notifyMutation(item.isStarred ? 'Removed from Starred' : 'Added to Starred', () => actions.star.mutateAsync({ item, value: !item.isStarred }));
    } else if (action === 'share') setActiveDialog('share');
    else if (action === 'delete') setActiveDialog('delete');
    else if (action === 'restore') notifyMutation('Item restored', () => actions.restore.mutateAsync({ item }));
    else if (action === 'purge') setActiveDialog('purge');
  };

  useLayoutEffect(() => {
    drive.current = isTrash || isActivity || loading || error ? null : {
      items, selected, open: item => runItemAction('open', item), closePreview: () => setPreviewItem(null)
    };
    return () => { drive.current = null; };
  });

  const toggleSelected = (item) => setSelected((current) => current.some((selectedItem) => selectedItem.id === item.id)
    ? current.filter((selectedItem) => selectedItem.id !== item.id)
    : [...current, item]);

  const bulkDelete = () => setActiveDialog('bulk-delete');
  const bulkStar = () => notifyMutation('Starred files updated', async () => {
    await Promise.all(selected.filter((item) => item.type === 'file').map((item) => actions.star.mutateAsync({ item, value: true })));
  });

  const createFolder = () => { setActiveItem(null); setActiveDialog('create'); };
  const typeOptions = [
    { value: '', label: 'All types' }, { value: 'image', label: 'Images' },
    { value: 'video', label: 'Videos' }, { value: 'audio', label: 'Audio' },
    { value: 'document', label: 'Documents' }, { value: 'other', label: 'Other' }
  ];

  return (
    <div>
      <div className="page-heading">
        <div className="min-w-0">
          {isDrive && folderId && <nav className="breadcrumbs" aria-label="Breadcrumb"><button type="button" onClick={() => navigate('/drive')}>My Drive</button>{crumbs.slice(1).map((crumb, index) => <span key={`${crumb.name}-${index}`} className="inline-flex items-center gap-1"><ChevronRight size={14} />{crumb.href ? <button type="button" onClick={() => navigate(crumb.href, { state: { breadcrumbs: parentData.slice(0, index + 1) } })}>{crumb.name}</button> : <span>{crumb.name}</span>}</span>)}</nav>}
          <div className="flex items-center gap-3"><h1>{title}</h1>{!['trash', 'search'].includes(page) && <span className="item-count">{items.length} {items.length === 1 ? 'item' : 'items'}</span>}</div>
          <p>{subtitle}</p>
        </div>
        <div className="page-actions">
          <div className="view-switch mobile-view-switch" aria-label="Display mode">
            <button type="button" aria-label="Grid view" aria-pressed={view === 'grid'} onClick={() => changeView('grid')} className={view === 'grid' ? 'view-active' : ''}><LayoutGrid size={16} /></button>
            <button type="button" aria-label="List view" aria-pressed={view === 'list'} onClick={() => changeView('list')} className={view === 'list' ? 'view-active' : ''}><List size={17} /></button>
          </div>
          {isDrive && <>
            <button type="button" className="btn-secondary" onClick={createFolder}><FolderPlus size={16} /> <span>New folder</span></button>
            <button type="button" className="btn-primary" onClick={onUpload}><Upload size={16} /> <span>Upload</span></button>
          </>}
          {searchMode &&           <button type="button" className={`btn-secondary ${filtersOpen ? 'filter-active' : ''}`} onClick={() => setFiltersOpen(!filtersOpen)}><Filter size={16} /> Filters</button>}
          {isTrash && items.length > 0 && <button type="button" className="btn-danger" onClick={() => setActiveDialog('empty-trash')}><Trash2 size={16} /> Empty trash</button>}
        </div>
      </div>

      {isAI && <DocumentWorkbench />}
      {searchMode && <div className="search-summary"><Search size={16} /><span>Results for <strong>{searchText || 'your search'}</strong></span>{searchPages.isFetching && <LoaderCircle size={15} className="animate-spin text-brand-600" />}{filtersOpen && <div className="filter-fields">
        <label>Type<select value={filters.type} onChange={(event) => setFilters((state) => ({ ...state, type: event.target.value }))}>{typeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label>From<input type="date" value={filters.from} onChange={(event) => setFilters((state) => ({ ...state, from: event.target.value }))} /></label>
        <label>To<input type="date" value={filters.to} onChange={(event) => setFilters((state) => ({ ...state, to: event.target.value }))} /></label>
        {(filters.type || filters.from || filters.to) && <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => setFilters({ type: '', from: '', to: '' })}>Clear filters</button>}
      </div>}</div>}

      {selected.length > 0 && !isTrash && <div className="bulk-toolbar">
        <button type="button" className="icon-button h-7 w-7" aria-label="Clear selection" onClick={() => setSelected([])}><X size={15} /></button>
        <span className="text-xs font-semibold text-slate-700">{selected.length} selected</span>
        <button type="button" onClick={() => setActiveDialog('bulk-share')}><Share2 size={15} /> Share</button>
        <button type="button" onClick={bulkStar} disabled={!selected.some((item) => item.type === 'file')}><Star size={15} /> Star</button>
        <button type="button" onClick={() => setActiveDialog('bulk-move')}><MoveRight size={15} /> Move</button>
        <button type="button" className="text-rose-600" onClick={bulkDelete}><Trash2 size={15} /> Delete</button>
      </div>}

      {!isActivity && <div className="sort-row">
        <span>{isDrive && folderId ? 'Folder contents' : 'Your files'}</span>
        <label className="sort-select"><ArrowUpDown size={14} /><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort items">{isAI && <option value="relevance">Relevance</option>}<option value="name">Name</option><option value="date">Last modified</option><option value="size">File size</option></select><ChevronDown size={13} /></label>
      </div>}

      {isDuplicates && duplicatesQuery.data?.length > 0 && <div className="search-summary">
        <Copy size={16} />
        <span><strong>{duplicatesQuery.data.length}</strong> duplicate group(s) found; up to <strong>{formatBytes(duplicatesQuery.data.reduce((total, group) => total + (group.wastedBytes || 0), 0))}</strong> can be recovered.</span>
      </div>}
      {isActivity && <div className="activity-list">
        {activityQuery.isLoading && <p className="py-8 text-center text-xs text-slate-400">Loading activity…</p>}
        {activityQuery.error && <p className="py-8 text-center text-xs text-rose-600">{getErrorMessage(activityQuery.error)}</p>}
        {!activityQuery.isLoading && !activityQuery.error && !(activityQuery.data || []).length && <p className="py-8 text-center text-xs text-slate-400">No file activity yet.</p>}
        {(activityQuery.data || []).map((entry) => <div key={entry.id} className="activity-row">
          <span className="activity-icon"><Download size={15} /></span>
          <div className="min-w-0 flex-1"><strong className="block truncate">{entry.fileName}</strong><small>{entry.action === 'download' ? 'Downloaded' : entry.action} · {formatDate(entry.createdAt)}</small></div>
        </div>)}
      </div>}

      {loading && <Skeleton rows={6} />}
      {error && !loading && <div className="error-state"><span className="empty-state-icon text-rose-500"><HardDrive size={23} /></span><h3>We couldn’t load this view</h3><p>{getErrorMessage(error)}</p><button className="btn-secondary mt-4" onClick={() => currentQuery.refetch?.()}>Try again</button></div>}
      {includeFolders && folderNames.isError && <p role="alert">Folder search unavailable. Showing file results only.</p>}
      {isEmpty && isAI && searchPages.hasNextPage && <p>No matches in the files loaded so far. Load more to continue.</p>}
      {isEmpty && !isActivity && !(isAI && searchPages.hasNextPage) && <EmptyState icon={isTrash ? Trash2 : searchMode ? Search : isShared ? Share2 : isDrive ? HardDrive : Star}
        title={emptyTitle(page, searchText)}
        message={emptyMessage(page)}
        action={isDrive && <button className="btn-primary" onClick={onUpload}><Upload size={16} /> Upload your first file</button>} />}
      {!loading && !error && items.length > 0 && <ItemCollection
        items={items}
        view={view}
        selected={selected}
        onSelect={toggleSelected}
        onAction={runItemAction}
        onOpen={(item) => item.type === 'folder' ? openFolder(item) : setPreviewItem(item)}
        isTrash={isTrash}
        isShared={isShared}
        selectable={!isTrash && !isShared}
        searchMode={searchMode}
      />}
      {searchMode && searchPages.hasNextPage && <div className="load-more"><button type="button" className="btn-secondary" onClick={() => searchPages.fetchNextPage()} disabled={searchPages.isFetchingNextPage}>{searchPages.isFetchingNextPage ? <LoaderCircle size={16} className="animate-spin" /> : <Plus size={16} />}Load more</button></div>}

      <FolderDialog open={activeDialog === 'create'} onClose={() => setActiveDialog('')} parentId={folderId || null} onCreate={(name) => notifyMutation('Folder created', () => actions.create.mutateAsync({ name, parentId: folderId || null }))} />
      {activeDialog === 'rename' && <RenameDialog item={activeItem} onClose={() => setActiveDialog('')} onRename={(name) => notifyMutation('Name updated', () => actions.rename.mutateAsync({ item: activeItem, name }))} />}
      {(activeDialog === 'move' || activeDialog === 'copy' || activeDialog === 'bulk-move') && <MoveDialog
        open
        onClose={() => setActiveDialog('')}
        item={activeItem}
        bulkItems={activeDialog === 'bulk-move' ? selected : null}
        action={activeDialog === 'copy' ? 'copy' : 'move'}
        onSubmit={(folder) => notifyMutation(activeDialog === 'copy' ? 'Copy created' : 'Items moved', async () => {
          if (activeDialog === 'copy') await actions.copy.mutateAsync({ item: activeItem, folderId: folder?.id || null });
          else {
            const moving = activeDialog === 'bulk-move' ? selected : [activeItem];
            await Promise.all(moving.map((item) => actions.move.mutateAsync({ item, folderId: folder?.id || null })));
          }
        })}
      />}
      {activeDialog === 'bulk-share' && <ShareSelectionDialog items={selected} onClose={() => setActiveDialog('')} />}
      {activeDialog === 'share' && <ShareDialog open item={activeItem} onClose={() => setActiveDialog('')} />}
      {activeDialog === 'summary' && <DocumentSummaryDialog item={activeItem} onClose={() => setActiveDialog('')} />}
      {['delete', 'purge', 'bulk-delete', 'empty-trash'].includes(activeDialog) && <ConfirmDialog
        open
        onClose={() => setActiveDialog('')}
        title={activeDialog === 'empty-trash' ? 'Empty trash?' : activeDialog === 'purge' ? 'Delete permanently?' : 'Move to trash?'}
        message={activeDialog === 'empty-trash'
          ? 'This permanently deletes every item in your trash. This action cannot be undone.'
          : activeDialog === 'purge'
            ? `“${activeItem?.name}” will be permanently deleted and its storage will be freed. This can’t be undone.`
            : activeDialog === 'bulk-delete'
              ? `${selected.length} selected items will be moved to trash.`
              : `“${activeItem?.name}” will be moved to trash. You can restore it later.`}
        confirmLabel={activeDialog === 'empty-trash' || activeDialog === 'purge' ? 'Delete permanently' : 'Move to trash'}
        destructive={activeDialog === 'empty-trash' || activeDialog === 'purge'}
        onConfirm={() => notifyMutation(
          activeDialog === 'purge' || activeDialog === 'empty-trash' ? 'Trash permanently deleted' : 'Moved to trash',
          async () => {
            if (activeDialog === 'purge') return actions.purge.mutateAsync({ item: activeItem });
            if (activeDialog === 'bulk-delete') {
              const ordered = [...selected].sort((a, b) => Number(a.type === 'folder') - Number(b.type === 'folder'));
              for (const item of ordered) await actions.remove.mutateAsync({ item });
              return;
            }
            if (activeDialog === 'empty-trash') {
              const ordered = [...items].sort((a, b) => Number(a.type === 'folder') - Number(b.type === 'folder'));
              for (const item of ordered) await trashApi.permanentlyDelete(item.type, item.id);
              return;
            }
            return actions.remove.mutateAsync({ item: activeItem });
          }
        )}
      />}
      {previewItem && <PreviewDialog item={previewItem} onClose={() => setPreviewItem(null)} onAnalyze={() => {
        setActiveItem(previewItem);
        setPreviewItem(null);
        setActiveDialog('summary');
      }} />}
    </div>
  );
}

function DocumentSummaryDialog({ item, onClose }) {
  const [result, setResult] = useState({ loading: true, summary: '', error: '' });

  useEffect(() => {
    let active = true;
    analyzeFile(item.id)
      .then(({ summary, analysis, plainLanguageSummary }) => {
        if (active) setResult({ loading: false, summary, analysis, plainLanguageSummary, error: '' });
      })
      .catch((cause) => {
        if (active) setResult({ loading: false, summary: '', error: getErrorMessage(cause) });
      });
    return () => { active = false; };
  }, [item.id]);

  const summaryLines = result.summary
    ? result.summary.split(/\n+/).map((line) => line.trim()).filter(Boolean)
    : [];
  const hasStepLabels = summaryLines.some((line) => /^step\s*\d+\s*[:.-]/i.test(line));
  const parsedSteps = hasStepLabels
    ? summaryLines.map((step) => step.replace(/^step\s*\d+\s*[:.-]?\s*/i, '').trim()).filter(Boolean)
    : summaryLines.length > 1
      ? summaryLines
      : (result.summary.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [result.summary])
        .map((step) => step.trim())
        .filter((step) => step.length > 0);

  return <Dialog
    open
    onClose={onClose}
    title="AI document summary"
    description={item.name}
    wide
  >
    {result.loading
      ? <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><LoaderCircle size={18} className="animate-spin text-brand-600" />Generating summary…</div>
      : result.error
        ? <p className="rounded-xl bg-rose-50 p-4 text-sm leading-6 text-rose-700">{result.error}</p>
        : parsedSteps.length
          ? <div className="max-h-[60vh] overflow-y-auto pr-1">
            {result.analysis && <section className="mb-5 rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-800">Writing analysis</h3>
              <p className="mt-2 text-sm text-slate-700">{result.analysis.estimate}</p>
              {result.analysis.signals.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm text-slate-600">
                {result.analysis.signals.map(signal => <li key={signal}>{signal}</li>)}
              </ul>}
              <p className="mt-2 text-xs text-slate-500">Style signals cannot establish whether a person or AI wrote the text.</p>
            </section>}
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Explanation in steps</p>
            <ol className="space-y-3">
              {parsedSteps.map((step, index) => (
                <li key={`${index}-${step.slice(0, 20)}`} className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{index + 1}</span>
                  <p className="pt-0.5 text-sm leading-6 text-slate-700">{step}</p>
                </li>
              ))}
            </ol>
            {result.plainLanguageSummary && result.plainLanguageSummary !== result.summary && <details className="mt-4 rounded-xl border border-slate-200 p-4">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">Plain-language summary</summary>
              <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">{result.plainLanguageSummary}</p>
            </details>}
          </div>
          : <p className="rounded-xl bg-slate-50 p-5 text-sm leading-7 text-slate-700">No meaningful text was found in this document.</p>}
  </Dialog>;
}

function ItemCollection({ items, view, selected, onSelect, onAction, onOpen, isTrash, isShared, selectable, searchMode }) {
  if (view === 'list') return (
    <div className="file-table-wrap">
      <table className="file-table">
        <thead><tr><th className="w-10"><span className="sr-only">Select</span></th><th>Name</th><th>Owner</th><th>Last modified</th><th>File size</th><th className="w-12"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{items.map((item) => <tr key={item.id}>
          <td>{selectable && <input type="checkbox" className="select-check" checked={selected.some((entry) => entry.id === item.id)} onChange={() => onSelect(item)} aria-label={`Select ${item.name}`} />}</td>
          <td><button type="button" className="file-name-button" onClick={() => onOpen(item)}><FileIcon item={item} /><span className="truncate font-medium">{item.name}</span>{item.isStarred && <StarMark active />}</button></td>
          <td className="text-slate-500">{item.permission ? item.permission === 'editor' ? 'Can edit' : 'Shared with you' : isTrash ? 'You' : isShared ? 'Shared' : 'You'}</td>
          <td className="text-slate-500">{formatDate(isTrash ? item.deletedAt : item.updatedAt || item.createdAt)}</td>
          <td className="text-slate-500">{item.type === 'folder' ? '—' : formatBytes(item.size)}</td>
          <td><ItemMenu item={item} onAction={onAction} isTrash={isTrash} isShared={isShared} /></td>
        </tr>)}</tbody>
      </table>
      {searchMode && <p className="px-4 py-3 text-[11px] text-slate-400">Type and date filters apply to files only.</p>}
    </div>
  );
  return (
    <div className="file-grid">
      {items.map((item) => <article key={item.id} className={`file-card ${selected.some((entry) => entry.id === item.id) ? 'file-card-selected' : ''}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {selectable && <input type="checkbox" className="select-check" checked={selected.some((entry) => entry.id === item.id)} onChange={() => onSelect(item)} aria-label={`Select ${item.name}`} />}
            <button type="button" onClick={() => onOpen(item)} className="flex min-w-0 items-center gap-3 text-left"><FileIcon item={item} /><span className="min-w-0 truncate text-sm font-semibold text-slate-800">{item.name}</span></button>
          </div>
          <ItemMenu item={item} onAction={onAction} isTrash={isTrash} isShared={isShared} />
        </div>
        {item.type === 'file' && <button type="button" className="file-card-preview" onClick={() => onOpen(item)}>
          <PreviewArtwork item={item} />
        </button>}
        {item.type === 'folder' && <button type="button" className="folder-card-content" onClick={() => onOpen(item)}>
          <div className="folder-content-tiles"><FileText size={18} /><FileImage size={18} /><FileSpreadsheet size={18} /></div>
          <span>{isTrash ? 'Folder' : 'Open folder'} <ChevronRight size={13} /></span>
        </button>}
        <div className="file-card-meta">
          <span className="truncate">{item.type === 'folder' ? isTrash ? 'Folder' : 'Folder' : formatBytes(item.size)}</span>
          <span>{formatDate(isTrash ? item.deletedAt : item.updatedAt || item.createdAt)}</span>
        </div>
        {(item.permission || item.isStarred) && <div className="flex items-center gap-2 pt-2">{item.permission && <span className="permission-pill">{item.permission}</span>}{item.isStarred && <StarMark active />}</div>}
        {item.isEncrypted && <div className="pt-2"><span className="permission-pill">AES-256 encrypted</span></div>}
        {item.duplicateGroup && <div className="pt-2"><span className="permission-pill">{item.duplicateGroup.files.length} copies · {formatBytes(item.wastedBytes)} recoverable</span></div>}
      </article>)}
      {searchMode && <p className="col-span-full px-1 text-[11px] text-slate-400">Type and date filters apply to files only.</p>}
    </div>
  );
}

function PreviewArtwork({ item }) {
  const kind = fileKind(item.mimeType, item.name);
  return <div className={`preview-artwork preview-${kind}`}>
    {kind === 'image' ? <div className="image-preview-placeholder"><span /><span /></div>
      : kind === 'pdf' ? <div className="document-preview"><span className="document-label">PDF</span><i /><i /><i /></div>
        : kind === 'sheet' ? <div className="sheet-preview"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
          : kind === 'slides' ? <div className="slide-preview"><i /><span /><span /></div>
            : <FileIcon item={item} large />}
  </div>;
}

function ItemMenu({ item, onAction, isTrash, isShared }) {
  const [open, setOpen] = useState(false);
  const options = isTrash
    ? [['restore', 'Restore', ArrowLeft], ['purge', 'Delete permanently', Trash2]]
    : [
      [item.type === 'folder' ? 'open' : 'preview', item.type === 'folder' ? 'Open' : 'Preview', item.type === 'folder' ? Grid2X2 : Search],
      ...(item.type === 'file' ? [['download', 'Download', Download]] : []),
      ...(item.type === 'file' ? [['summarize', 'AI document summary', FileText]] : []),
      ...(!isShared ? [['rename', 'Rename', Pencil], ['move', 'Move', MoveRight]] : []),
      ...(!isShared && item.type === 'file' ? [['copy', 'Make a copy', Copy], ['star', item.isStarred ? 'Remove from Starred' : 'Add to Starred', Star]] : []),
      ...(!isShared ? [['share', 'Share', Share2]] : []),
      ...(!isShared ? [['delete', 'Move to trash', Trash2]] : [])
    ];
  return (
    <div className="relative">
      <button type="button" className="icon-button h-8 w-8" aria-label={`Actions for ${item.name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis size={18} /></button>
      {open && <><button type="button" className="fixed inset-0 z-30 cursor-default" aria-label="Close actions menu" onClick={() => setOpen(false)} /><div className="item-menu" role="menu">
        {options.map(([action, label, Icon]) => <button key={action} type="button" role="menuitem" className={action === 'delete' || action === 'purge' ? 'text-rose-600' : ''} onClick={() => { setOpen(false); onAction(action, item); }}><Icon size={15} />{label}</button>)}
      </div></>}
    </div>
  );
}

function FolderDialog({ open, onClose, parentId, onCreate }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await onCreate(name.trim());
    setBusy(false);
    setName('');
  };
  return <Dialog open={open} onClose={onClose} title="Create a new folder" description="Give your folder a name that’s easy to find.">
    <form onSubmit={submit} className="space-y-4"><label className="field-label">Folder name<input className="text-field" autoFocus maxLength={255} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Product design" required /></label><div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create folder'}</button></div></form>
  </Dialog>;
}

function RenameDialog({ item, onClose, onRename }) {
  const [name, setName] = useState(item?.name || '');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => { event.preventDefault(); if (!name.trim()) return; setBusy(true); await onRename(name.trim()); setBusy(false); };
  return <Dialog open={Boolean(item)} onClose={onClose} title="Rename item" description="A clear name makes everything easier to find.">
    <form onSubmit={submit} className="space-y-4"><label className="field-label">Name<input className="text-field" autoFocus maxLength={255} value={name} onChange={(event) => setName(event.target.value)} required /></label><div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div></form>
  </Dialog>;
}

function MoveDialog({ open, onClose, item, bulkItems, action, onSubmit }) {
  const [current, setCurrent] = useState(null);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const contents = useQuery({ queryKey: ['folder-picker', current || 'root'], queryFn: () => foldersApi.getFolderContents(current), enabled: open });
  const folders = (contents.data?.folders || []).filter((folder) => !(item?.type === 'folder' && folder.id === item.id));
  const submit = async () => { setBusy(true); await onSubmit(target); setBusy(false); };
  return <Dialog open={open} onClose={onClose} title={action === 'copy' ? 'Choose a destination' : 'Move to'} description={action === 'copy' ? `Choose where to place a copy of “${item?.name}”.` : `Choose a folder for ${bulkItems?.length ? `${bulkItems.length} items` : `“${item?.name}”`}.`}>
    <div className="folder-picker">
      <button type="button" className={`folder-picker-row ${target === null ? 'folder-picker-active' : ''}`} onClick={() => { setCurrent(null); setTarget(null); }}><HardDrive size={17} /><span>My Drive</span>{target === null && <Check size={16} className="ml-auto text-brand-600" />}</button>
      {current && <button type="button" className="folder-picker-back" onClick={() => setCurrent(null)}><ArrowLeft size={14} /> Back to My Drive</button>}
      {contents.isLoading ? <div className="py-5 text-center text-xs text-slate-400"><LoaderCircle size={16} className="mx-auto animate-spin" />Loading folders…</div>
        : folders.map((folder) => <div key={folder.id} className={`folder-picker-row ${target?.id === folder.id ? 'folder-picker-active' : ''}`}>
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setTarget(folder)}><FileIcon item={{ type: 'folder' }} /><span className="truncate">{folder.name}</span></button>
          {target?.id === folder.id && <Check size={15} className="text-brand-600" />}
          <button type="button" className="icon-button h-7 w-7" aria-label={`Open ${folder.name}`} onClick={() => setCurrent(folder.id)}><ChevronRight size={15} /></button>
        </div>)}
      {!contents.isLoading && !folders.length && <p className="py-5 text-center text-xs text-slate-400">No folders in this location.</p>}
    </div>
    <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button type="button" className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Working…' : action === 'copy' ? 'Copy here' : 'Move here'}</button></div>
  </Dialog>;
}

function DraftActions({ draft }) {
  return <>
    <a className="btn-primary" href={draft.gmail} target="_blank" rel="noopener noreferrer"><Mail size={15}/> Compose in Gmail</a>
    <a className="btn-secondary" href={draft.mail}>Use email app</a>
  </>;
}

function ShareSelectionDialog({ items, onClose }) {
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [permission, setPermission] = useState('viewer');
  const [rows, setRows] = useState([]);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const failed = rows.filter(row => !row.result);
  const drafts = rows.filter(row => row.result && !row.result.emailSent);
  const message = [
    'I shared the following items with you in Cloudspace as a ' + permission + '.',
    'Sign in with ' + email.trim() + '. Verify this address before accepting invitations within 7 days.',
    ...drafts.map(({ item, result }) => item.name + '\n' + result.invitationUrl)
  ].join('\n\n');
  const draft = shareDraft(email.trim(), drafts.length + ' shared items — Cloudspace', message);
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const keep = rows.filter(row => row.result);
    setDone(keep.length);
    try {
      const batch = await shareSelection(rows.length ? failed.map(row => row.item) : items,
        email.trim(), permission, sharesApi.shareWithUser, count => setDone(keep.length + count));
      setRows([...keep, ...batch]);
      client.invalidateQueries({ queryKey: ['shares'] });
    } finally { setBusy(false); }
  };
  return <Dialog open onClose={() => !busy && onClose()} title={'Share ' + items.length + ' items'}
    description="Private access for one email address. Each item counts toward the invitation limit of 12 per 15 minutes.">
    <form onSubmit={submit} className="space-y-3">
      <label className="block">Recipient email
        <input className="text-field" type="email" required value={email} disabled={busy || rows.some(row => row.result)} onChange={e => setEmail(e.target.value)} />
      </label>
      <select className="text-field" aria-label="Permission" value={permission} disabled={busy || rows.some(row => row.result)} onChange={e => setPermission(e.target.value)}>
        <option value="viewer">Viewer</option><option value="editor">Editor</option>
      </select>
      <ul className="max-h-44 overflow-auto break-words text-sm" aria-live="polite">
        {(rows.length ? rows : items.map(item => ({ item }))).map(({item, result, skipped, error}) =>
          <li className="py-1" key={item.type + item.id}>{item.name} {skipped ? '— Deferred due to invitation limit' : error ? '— ' + getErrorMessage(error) : result ?
            (result.pending ? '— Invitation created' : '— Access granted') + (result.emailSent ? ', email sent' : ', email not sent') : ''}</li>)}
      </ul>
      {(!rows.length || failed.length > 0) && <button className="btn-primary" disabled={busy}>
        {busy ? 'Sharing ' + done + ' of ' + items.length : rows.length ? 'Retry unfinished items' : 'Share selected items'}
      </button>}
      {!busy && drafts.length > 0 && <section className="space-y-2 text-sm">
        <p>Automatic email was unavailable for {drafts.length} items. Send the prepared message yourself before closing.</p>
        <textarea className="text-field" aria-label="Invitation message" rows={4} readOnly value={message} onFocus={e => e.target.select()} />
        {draft.gmail.length < 1900 && <a className="btn-secondary" href={draft.gmail} target="_blank" rel="noreferrer">Open Gmail draft</a>}
        <button type="button" className="btn-secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(message); toast.success('Message copied'); }
          catch { toast.error('Select and copy the invitation message above.'); }
        }}>Copy message</button>
      </section>}
    </form>
  </Dialog>;
}

function ShareDialog({ open, item, onClose }) {
  const queryClient = useQueryClient();
  const resourceType = item?.type || 'file';
  const shares = useQuery({ queryKey: ['shares', resourceType, item?.id], queryFn: () => sharesApi.getShares(resourceType, item.id), enabled: open && Boolean(item) });
  const [email, setEmail] = useState('');
  const [emailLinkTo, setEmailLinkTo] = useState('');
  const [draft, setDraft] = useState(null);
  const [publicDraft, setPublicDraft] = useState(null);
  const [permission, setPermission] = useState('viewer');
  const [expires, setExpires] = useState('');
  const [activeLink, setActiveLink] = useState(null);
  const link = activeLink?.url;
  const whatsapp = whatsappShareUrl(item?.name, activeLink);
  const [busy, setBusy] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['shares', resourceType, item?.id] });
  const generateLink = async (recipient, defaultExpiry = null) => {
    const result = await sharesApi.createPublicLink(
      resourceType,
      item.id,
      expires ? new Date(`${expires}T23:59:59`).toISOString() : defaultExpiry,
      recipient
    );
    setPublicDraft(null);
    setActiveLink({ ...result.share, url: result.url });
    await queryClient.invalidateQueries({ queryKey: ['shares', resourceType, item.id] });
    return result;
  };
  const createLink = async () => {
    setBusy(true);
    try {
      const { url } = await generateLink();
      await navigator.clipboard.writeText(url);
      toast.success('Public link copied');
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };
  const prepareWhatsApp = async () => {
    setBusy(true);
    try {
      await generateLink(undefined, new Date(Date.now() + 86400000).toISOString());
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };
  const emailLink = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { url, share, emailSent, deliveryIssue } = await generateLink(emailLinkTo.trim());
      if (emailSent) {
        setEmailLinkTo('');
        toast.success('View-only link sent');
        return;
      }
      const body = `I shared "${item.name}" with you. Open this view-only link:\n\n${url}`;
      setPublicDraft({ id: share.id, email: emailLinkTo.trim(), issue: deliveryIssue,
        ...shareDraft(emailLinkTo.trim(), item.name, body) });
      setEmailLinkTo('');
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };
  const submitUser = async (event) => {
    event.preventDefault();
    setBusy(true);
    const recipientEmail = email.trim();
    try {
      const result = await sharesApi.shareWithUser(resourceType, item.id, recipientEmail, permission);
      setDraft(null);
      setEmail('');
      if (result.emailSent) {
        toast.success(result.pending
          ? `Invitation sent to ${recipientEmail} with ${permission} access`
          : `Access granted to ${recipientEmail} with ${permission} permission`);
      } else {
        const message = result.pending
          ? `You are invited to ${permission === 'editor' ? 'edit' : 'view'} "${item.name}" in Cloudspace. Sign in or create an account using ${recipientEmail}, verify that email address, then open this invitation (expires in 7 days):\n\n${result.invitationUrl}`
          : `${permission === 'editor' ? 'Editor' : 'Viewer'} access to "${item.name}" in Cloudspace has been granted to ${recipientEmail}.\n\nOpen Cloudspace: ${result.invitationUrl}`;
        setDraft({
          id: result.share.id, email: recipientEmail, permission,
          issue: result.deliveryIssue, url: result.invitationUrl, pending: result.pending,
          ...shareDraft(recipientEmail, item.name, message)
        });
      }
      refresh();
    } catch (error) { toast.error(getErrorMessage(error)); refresh(); }
    finally { setBusy(false); }
  };
  const revoke = async (shareId) => {
    try {
      await sharesApi.revokeShare(shareId);
      setDraft(current => current?.id === shareId ? null : current);
      setPublicDraft(current => current?.id === shareId ? null : current);
      setActiveLink(current => current?.id === shareId ? null : current);
      toast.success('Access revoked');
      refresh();
    }
    catch (error) { toast.error(getErrorMessage(error)); }
  };
  const copyLink = async (share) => {
    const url = share.url || (resourceType === 'file'
      ? new URL(api.getUri({ url: `/shares/public/${share.token}/download/${item.id}` }), window.location.origin).href
      : `${window.location.origin}/s/${share.token}`);
    try { await navigator.clipboard.writeText(url); toast.success('Link copied'); setPublicDraft(null); setActiveLink({ ...share, url }); }
    catch (error) { toast.error(getErrorMessage(error)); }
  };
  return <Dialog open={open} onClose={onClose} title={`Share “${item?.name || ''}”`} description="Invite by email or share a view-only link through WhatsApp or email." wide>
    <div className="space-y-5">
      <form onSubmit={submitUser} className="share-invite">
        <input type="email" className="text-field flex-1" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Recipient email address" required />
        <select className="select-field" value={permission} onChange={(event) => setPermission(event.target.value)} aria-label="Permission"><option value="viewer">Viewer</option><option value="editor">Editor</option></select>
        <button className="btn-primary" type="submit" disabled={busy}><Mail size={15} /> {busy ? 'Please wait…' : 'Invite'}</button>
      </form>
      {draft ? <div role="status" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
        <p className="font-semibold">{draft.pending ? 'Invitation saved' : 'Access granted'} · {draft.issue ? 'Delivery unconfirmed' : 'Email not sent yet'}</p>
        <p>Open a draft below, review it and press Send.</p>
        <p>{draft.issue} Send this link to <strong className="break-all">{draft.email}</strong> for {draft.permission} access.
          {draft.pending && ' Only the invited address can accept it. The link expires in 7 days.'}</p>
        <input className="text-field w-full" aria-label="Private invitation link" readOnly value={draft.url} onFocus={event => event.target.select()} />
        <div className="flex flex-wrap gap-2">
          <DraftActions draft={draft} />
          <button type="button" className="btn-secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(draft.url); toast.success('Private link copied'); }
            catch { toast.error('Select the invitation link and copy it manually.'); }
          }}><Copy size={15}/> Copy private link</button>
        </div>
      </div> : <p className="-mt-3 text-xs leading-5 text-slate-400">Recipients can create an account and verify their email to accept. If automatic delivery fails, you can send the invitation from your email app.</p>}
      <div className="share-link-card">
        <div className="flex items-center gap-3"><span className="icon-tile bg-blue-50 text-brand-600"><Share2 size={18} /></span><div><p className="text-sm font-semibold text-slate-800">Public link</p><p className="text-xs text-slate-500">Anyone with the link can view</p></div></div>
        <div className="mt-4 flex flex-wrap items-end gap-2"><label className="field-label flex-1">Link expires (optional)<input type="date" min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} className="text-field mt-1" value={expires} disabled={busy} onChange={(event) => { setExpires(event.target.value); setActiveLink(null); }} /></label><button type="button" className="btn-secondary" onClick={createLink} disabled={busy}>{busy ? 'Creating…' : 'Create link'}</button></div>
        {link && <div className="mt-3 flex items-center gap-2 rounded-lg bg-white p-2"><input className="min-w-0 flex-1 bg-transparent text-xs text-slate-500 outline-none" readOnly value={link} aria-label="Public link" /><button type="button" className="btn-primary !px-3 !py-2" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success('Link copied')).catch((error) => toast.error(getErrorMessage(error)))}><Copy size={14} /> Copy</button></div>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {whatsapp ? (
            <a className="btn-secondary !text-emerald-700" href={whatsapp} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={16} /> Open WhatsApp
            </a>
          ) : (
            <button type="button" className="btn-secondary !text-emerald-700" disabled={busy} onClick={prepareWhatsApp}>
              <MessageCircle size={16} /> Create WhatsApp link
            </button>
          )}
          <p className="min-w-0 flex-1 basis-48 text-xs leading-5 text-slate-500">
            {whatsapp
              ? 'Choose a chat, review the link above and press Send in WhatsApp.'
              : expires ? 'The link will expire on the selected date.' : 'New WhatsApp links expire in 24 hours unless you choose a date.'}
          </p>
        </div>
        <form onSubmit={emailLink} className="mt-4 flex flex-wrap gap-2">
          <input type="email" className="text-field min-w-0 flex-1" value={emailLinkTo} onChange={(event) => setEmailLinkTo(event.target.value)} placeholder="Recipient email address" required />
          <button type="submit" className="btn-secondary" disabled={busy}><Mail size={15} /> Email view-only link</button>
        </form>
        {publicDraft && <div role="status" className="mt-3 space-y-2 text-xs">
          <p className="break-all">{publicDraft.issue} Open the draft for {publicDraft.email} and press Send.</p>
          <div className="flex flex-wrap gap-2"><DraftActions draft={publicDraft}/></div>
        </div>}
        <p className="mt-2 text-xs leading-4 text-slate-500">Anyone with this link can view the {resourceType}.</p>
      </div>
      <div><h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">People with access</h3>
        {shares.isLoading ? <div className="py-4 text-center text-xs text-slate-400">Loading access…</div> : shares.error ? <p className="text-xs text-rose-600">{getErrorMessage(shares.error)}</p> : (shares.data || []).length === 0 ? <p className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-400">No one else has access yet.</p> :
          <div className="divide-y divide-slate-100">{shares.data.map((share) => <div key={share.id} className="flex items-center gap-3 py-3">
            <span className="avatar avatar-small">{share.sharedWithUid ? share.sharedWithUid.slice(0, 1).toUpperCase() : <Share2 size={14} />}</span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-700">{share.sharedWithEmail || (share.sharedWithUid ? `User ${share.sharedWithUid.slice(0, 8)}` : 'Anyone with the link')}</p><p className="text-xs text-slate-400">{share.invitationStatus === 'pending' ? `${share.permission} · ${share.invitationExpiresAt && new Date(share.invitationExpiresAt) <= new Date() ? 'Invitation expired' : 'Invitation pending'}` : share.sharedWithUid ? `${share.permission} access` : 'Public link'}{share.expiresAt ? ` · expires ${formatDate(share.expiresAt)}` : ''}</p></div>
            {whatsappShareUrl(item.name, share) && <a className="icon-button !text-emerald-700" href={whatsappShareUrl(item.name, share)} target="_blank" rel="noopener noreferrer" aria-label="Share existing link on WhatsApp" title="Share existing link on WhatsApp"><MessageCircle size={16} /></a>}
            {share.token && <button type="button" className="icon-button" aria-label="Copy share link" onClick={() => copyLink(share)}><Copy size={15} /></button>}
            <button type="button" className="text-xs font-semibold text-rose-500 hover:text-rose-700" onClick={() => revoke(share.id)}>Revoke</button>
          </div>)}</div>}
      </div>
    </div>
  </Dialog>;
}

function ConfirmDialog({ open, onClose, title, message, confirmLabel, destructive, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const confirm = async () => { setBusy(true); await onConfirm(); setBusy(false); };
  return <Dialog open={open} onClose={onClose} title={title} description={message}>
    <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button type="button" className={destructive ? 'btn-danger' : 'btn-primary'} onClick={confirm} disabled={busy}>{busy ? 'Please wait…' : confirmLabel}</button></div>
  </Dialog>;
}

export function PublicSharePage() {
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [folderTrail, setFolderTrail] = useState([]);
  const [preview, setPreview] = useState(null);
  const requestedFolderId = new URLSearchParams(location.search).get('folderId');
  const query = useQuery({ queryKey: ['public-share', token, requestedFolderId], queryFn: () => sharesApi.getPublicShare(token, requestedFolderId) });
  const data = query.data;
  useEffect(() => {
    if (data?.share.resourceType === 'file' && data.downloadUrl) {
      window.location.replace(data.downloadUrl);
    }
  }, [data]);
  if (query.isLoading) return <div className="public-page"><span className="spinner" /></div>;
  if (query.error) return <div className="public-page"><EmptyState icon={Share2} title="This link isn’t available" message={getErrorMessage(query.error)} action={<a href="/login" className="btn-secondary">Go to Cloudspace</a>} /></div>;
  if (data.share.resourceType === 'file' && data.downloadUrl) {
    return <div className="public-page"><div className="public-content text-center text-sm text-slate-500">Opening shared file…</div></div>;
  }
  const isFolder = data.share.resourceType === 'folder';
  const resource = isFolder ? data.resource : data.resource;
  const content = data.contents || {};
  const folderItems = (content.folders || []).map((item) => ({ ...item, type: 'folder' }));
  const fileItems = (content.files || []).map((item) => ({ ...item, type: 'file' }));
  const items = [...folderItems, ...fileItems];
  const rootId = data.rootFolderId;
  const crumbs = folderTrail.length ? folderTrail : [{ id: rootId, name: resource.name }];
  const openPublicFolder = (item) => {
    const trail = folderTrail.length ? folderTrail : [{ id: rootId, name: resource.name }];
    setFolderTrail([...trail, { id: item.id, name: item.name }]);
    navigate(`/s/${token}?folderId=${item.id}`);
  };
  const upFolder = () => {
    if (crumbs.length <= 1) {
      setFolderTrail([]);
      navigate(`/s/${token}`);
      return;
    }
    const next = crumbs.slice(0, -1);
    setFolderTrail(next);
    navigate(next.length === 1 ? `/s/${token}` : `/s/${token}?folderId=${next[next.length - 1].id}`);
  };
  const openFile = (item) => {
    if (item.downloadUrl) setPreview({ item, url: item.downloadUrl });
    else setPreview({ item, url: '' });
  };
  return <div className="public-page">
    <header className="public-header"><div className="brand-lockup"><span className="brand-mark"><HardDrive size={19} /></span><span>cloud<span className="font-normal text-slate-400">space</span></span></div><a href="/login" className="btn-secondary">Sign in</a></header>
    <main className="public-content">
      <div className="public-label"><Share2 size={14} /> Shared with you</div>
      <h1>{resource.name}</h1><p>{isFolder ? 'Browse the files and folders in this shared drive.' : `${formatBytes(resource.size)} · ${resource.mimeType || 'File'}`}</p>
      {isFolder && requestedFolderId && <div className="breadcrumbs mt-5"><button type="button" onClick={upFolder}><ArrowLeft size={14} /> Back</button>{crumbs.map((crumb) => <span key={crumb.id}><ChevronRight size={14} />{crumb.name}</span>)}</div>}
      {!isFolder ? <button type="button" className="public-file-card" onClick={() => openFile({ ...resource, type: 'file', downloadUrl: data.downloadUrl })}><FileIcon item={{ ...resource, type: 'file' }} large /><span className="min-w-0 flex-1 text-left"><strong className="block truncate">{resource.name}</strong><small>{formatBytes(resource.size)}</small></span><Download size={18} className="text-brand-600" /></button> :
        items.length ? <div className="public-file-list">{items.map((item) => <button key={item.id} type="button" className="public-file-card" onClick={() => item.type === 'folder' ? openPublicFolder(item) : openFile(item)}><FileIcon item={item} /><span className="min-w-0 flex-1 text-left"><strong className="block truncate">{item.name}</strong><small>{item.type === 'folder' ? 'Folder' : formatBytes(item.size)}</small></span>{item.type === 'folder' ? <ChevronRight size={17} /> : <Download size={17} />}</button>)}</div>
          : <EmptyState icon={HardDrive} title="This folder is empty" message="There aren’t any shared items in this folder yet." />}
    </main>
    {preview && <PreviewDialog item={preview.item} publicUrl={preview.url} onClose={() => setPreview(null)} />}
  </div>;
}

function emptyTitle(page, query) {
  if (page === 'trash') return 'Your trash is empty';
  if (page === 'shared') return 'Nothing shared with you yet';
  if (page === 'starred') return 'No starred files yet';
  if (page === 'recent') return 'No recent files yet';
  if (page === 'search') return query ? 'No matching items' : 'Search your files';
  return 'This space is ready for you';
}

function emptyMessage(page) {
  if (page === 'trash') return 'Deleted items will appear here. You can restore them or remove them permanently.';
  if (page === 'shared') return 'When someone shares a file or folder with you, you’ll find it here.';
  if (page === 'starred') return 'Star the files you use often and they’ll be waiting here.';
  if (page === 'recent') return 'Files you open or download will show up here.';
  if (page === 'search') return 'Try another name, or clear your filters and search again.';
  return 'Upload a file or create a folder to get started.';
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
