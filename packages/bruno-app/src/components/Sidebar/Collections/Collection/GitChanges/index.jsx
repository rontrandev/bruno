import React, { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'components/Modal';
import Button from 'ui/Button';

const GitChanges = ({ collectionPath, onClose }) => {
  const [state, setState] = useState(null);
  const [selected, setSelected] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const statusLabel = (code) => ({ '?': 'Untracked', 'M': 'Modified', 'A': 'Added', 'D': 'Deleted', 'R': 'Renamed', 'C': 'Copied', 'U': 'Conflict' }[code] || code);

  const refresh = useCallback(async () => {
    const result = await window.ipcRenderer.invoke('renderer:get-git-changes', { collectionPath });
    setState(result);
    setSelected([]);
  }, [collectionPath]);
  useEffect(() => {
    setPending(true);
    refresh().catch((err) => setError(err.message)).finally(() => setPending(false));
  }, [refresh]);

  const run = async (operation) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    setNotice('');
    try {
      const result = await operation();
      if (result?.commit) {
        setNotice('Created commit ' + result.commit);
        setMessage('');
      } else if (result?.pushed) {
        setNotice('Push completed.');
      }
    } catch (err) {
      setError(err.message);
    }
    try {
      await refresh();
    } catch (err) {
      setState(null);
      setError((previous) => [previous, 'Refresh failed: ' + err.message].filter(Boolean).join(' '));
    }
    busy.current = false;
    setPending(false);
  };
  const invoke = (channel, data = {}) => window.ipcRenderer.invoke('renderer:' + channel, { collectionPath, ...data });
  return (
    <Modal size="lg" title="Git Changes" handleCancel={onClose} hideFooter>
      <div className="flex flex-col gap-3" style={{ maxHeight: '70vh', overflowY: 'auto', overflowWrap: 'anywhere' }}>
        <p>Changes cover the entire repository.</p>
        {state && (
          <>
            <div>Repository: {state.root}</div>
            <div>Branch: {state.branch || 'Detached HEAD'}</div>
            <div>
              <strong>Unstaged changes</strong>
              {state.unstaged.length === 0 && <div>No unstaged changes</div>}
              {state.unstaged.map((row) => (
                <label key={row.path} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selected.includes(row.path)}
                    disabled={pending}
                    onChange={(event) => setSelected(event.target.checked ? [...selected, row.path] : selected.filter((p) => p !== row.path))}
                  />
                  <span>{statusLabel(row.worktree)} {row.original ? row.original + ' → ' : ''}{row.path}</span>
                </label>
              ))}
              <Button type="button" disabled={pending || !selected.length} onClick={() => run(() => invoke('stage-git-changes', { paths: selected }))}>Stage selected</Button>
            </div>
            <div>
              <strong>Staged changes</strong>
              {state.staged.length === 0 && <div>No staged changes</div>}
              {state.staged.map((row) => <div key={row.path}>{statusLabel(row.index)} {row.original ? row.original + ' → ' : ''}{row.path}</div>)}
            </div>
            <label htmlFor="git-commit-message">Commit message</label>
            <textarea id="git-commit-message" className="input" value={message} onChange={(event) => setMessage(event.target.value)} disabled={pending} />
            {state.commitReason && <div>{state.commitReason}</div>}
            <Button type="button" disabled={pending || !!state.commitReason || !message.trim()} onClick={() => run(() => invoke('commit-git-changes', { message, review: state.review }))}>Commit</Button>
            <div>Push destination: {state.destination ? state.destination.remote + ' / ' + state.destination.ref : state.pushReason}</div>
            <Button
              type="button"
              disabled={pending || !state.destination}
              onClick={() => run(() => invoke('push-git-changes', { destination: state.destination }))}
            >Push
            </Button>
          </>
        )}
        {pending && <div>Working…</div>}
        {error && <div role="alert">{error}</div>}
        {notice && <div role="status">{notice}</div>}
        <Button type="button" disabled={pending} onClick={() => run(async () => {})}>Refresh</Button>
      </div>
    </Modal>
  );
};

export default GitChanges;
