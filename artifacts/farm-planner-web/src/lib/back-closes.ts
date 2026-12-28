type Mark = { filled?: boolean } | null;
const isOurs = () => Boolean((window.history.state as Mark)?.filled);

/** Lets the phone's back button close something that fills the app, instead of leaving the page. */
export function backCloses(close: () => void): { opened: () => void; closed: () => void } {
  const onBack = () => { if (!isOurs()) close(); };
  return {
    opened: () => {
      window.history.pushState({ filled: true }, '');
      window.addEventListener('popstate', onBack);
    },
    closed: () => {
      window.removeEventListener('popstate', onBack);
      if (isOurs()) window.history.back();
    },
  };
}
