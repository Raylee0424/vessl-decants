import { createContext, useContext, useEffect } from 'react';
import { Link } from 'react-router-dom';

export const AdminCtx = createContext(null);
export const useAdmin = () => useContext(AdminCtx);

export const LEAVE_MESSAGE = 'You have unsaved changes. Leave this page and lose them?';

// Registers unsaved state: beforeunload for tab close/reload, flag for own links.
export function useDirty(dirty) {
  const { dirtyRef } = useAdmin();
  useEffect(() => {
    dirtyRef.current = dirty;
    if (!dirty) return undefined;
    const h = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty, dirtyRef]);
  useEffect(() => () => { dirtyRef.current = false; }, [dirtyRef]);
}

export function useConfirmLeave() {
  const { dirtyRef } = useAdmin();
  return () => !dirtyRef.current || window.confirm(LEAVE_MESSAGE);
}

export function GuardedLink({ onClick, ...props }) {
  const ok = useConfirmLeave();
  return (
    <Link
      {...props}
      onClick={(e) => {
        if (!ok()) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
    />
  );
}
