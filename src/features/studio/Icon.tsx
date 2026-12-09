export type IconName =
  | 'marker' | 'regions'
  | 'hum' | 'hiss' | 'declip' | 'loudness' | 'statistics' | 'findClip' | 'findGlitch' | 'repair' | 'channels'
  | 'new'
  | 'open'
  | 'save'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'crop'
  | 'delete'
  | 'undo'
  | 'redo'
  | 'select'
  | 'zoom'
  | 'normalize'
  | 'noise'
  | 'click'
  | 'playAll'
  | 'play'
  | 'pause'
  | 'stop'
  | 'start'
  | 'end'
  | 'rewind'
  | 'forward'
  | 'loop'
/** Original 16px flat-colour toolbar artwork, no vendor assets. */
export default function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, React.ReactNode> = {
    marker: <path d="M3 1v14M4 1h9l-3 3 3 3H4" stroke="#6b4520" fill="#f3cb44"/>,
    regions: <><path d="M2 2v12M14 2v12M2 3h12" stroke="#206b38"/><path d="M5 5h6v7H5z" fill="#cde2f6" stroke="#315d96"/></>,
    hum: <><path d="M0 8Q2 0 4 8T8 8T12 8T16 8" stroke="#000080" fill="none"/><path d="M2 14L14 2" stroke="#b22" strokeWidth="2"/></>,
    hiss: <><path d="M1 3h14M1 6h14M1 9h14M1 12h14" stroke="#888" strokeDasharray="1 2"/><path d="M3 14L13 2" stroke="#b22" strokeWidth="2"/></>,
    declip: <><path d="M0 12L4 3h6l6 9" stroke="#b22" fill="none"/><path d="M4 3Q7-2 10 3" stroke="#15802a" fill="none"/></>,
    loudness: <><path d="M2 15V7h3v8M7 15V2h3v13M12 15V5h3v10" fill="#278b32"/><path d="M7 2h3M12 5h3" stroke="#c22" strokeWidth="2"/></>,
    statistics: <><path d="M2 1h12v14H2z" fill="white" stroke="#666"/><path d="M4 4h8M4 7h8M4 10h8M7 3v10" stroke="#204d98"/></>,
    findClip: <><path d="M0 5h6V2h5v3h5" stroke="#b22" fill="none"/><circle cx="8" cy="9" r="4" fill="#d3edf9" stroke="#333"/><path d="M11 12l4 3" stroke="#333" strokeWidth="2"/></>,
    findGlitch: <><path d="M0 6h4L6 0l2 12 2-6h6" stroke="#000080" fill="none"/><circle cx="9" cy="9" r="4" fill="#d3edf9" stroke="#333"/><path d="M12 12l3 3" stroke="#333" strokeWidth="2"/></>,
    repair: <><path d="M1 6l5-5 9 9-5 5z" fill="#e3bf83" stroke="#805525"/><path d="M5 7l2-2 4 4-2 2z" fill="#f6ead0"/></>,
    channels: <><path d="M0 4h12l-3-3m3 11H0l3 3" stroke="#174a96" fill="none"/><path d="M15 1v14" stroke="#666"/></>,
    new: (
      <>
        <path fill="white" stroke="#666" d="M4 1h6l3 3v11H4z" />
        <path fill="#ddd" stroke="#666" d="M10 1v4h3" />
      </>
    ),
    open: (
      <>
        <path fill="#f4d15a" stroke="#8b722b" d="M1 4h5l2 2h7v8H1z" />
        <path fill="#ffe798" stroke="#8b722b" d="m1 14 3-6h12l-3 6z" />
      </>
    ),
    save: (
      <>
        <path fill="#4776ad" stroke="#173969" d="M2 1h11l2 2v12H2z" />
        <path fill="white" d="M4 2h7v4H4zM4 9h9v5H4z" />
        <path fill="#aaa" d="M9 2h2v3H9z" />
      </>
    ),
    cut: (
      <>
        <path stroke="#444" strokeWidth="1.6" d="m5 10 7-9M8 10 3 1" />
        <circle cx="4" cy="12" r="2.4" fill="none" stroke="#3368a5" />
        <circle cx="10" cy="12" r="2.4" fill="none" stroke="#3368a5" />
      </>
    ),
    copy: (
      <>
        <path fill="white" stroke="#666" d="M1 1h8v10H1zM6 5h8v10H6z" />
        <path stroke="#3d66a2" d="M8 8h4M8 10h4M8 12h4" />
      </>
    ),
    paste: (
      <>
        <path fill="#d4a15c" stroke="#7b571e" d="M2 3h11v12H2z" />
        <path fill="#ccc" stroke="#666" d="M5 1h5v4H5z" />
        <path fill="white" stroke="#666" d="M7 7h8v8H7z" />
      </>
    ),
    crop: (
      <>
        <path stroke="#333" strokeWidth="2" d="M4 0v12h12M0 4h12v12" />
        <path stroke="#4b70b2" d="m2 14 12-12" />
      </>
    ),
    delete: <path stroke="#b31919" strokeWidth="3" d="m3 3 10 10M13 3 3 13" />,
    undo: (
      <>
        <path fill="none" stroke="#174c99" strokeWidth="2" d="M3 7c7-9 17 6 5 6" />
        <path fill="#174c99" d="M1 2v7h7z" />
      </>
    ),
    redo: (
      <>
        <path fill="none" stroke="#174c99" strokeWidth="2" d="M13 7C6-2-4 13 8 13" />
        <path fill="#174c99" d="M15 2v7H8z" />
      </>
    ),
    select: <path fill="white" stroke="#111" d="m3 1 9 9-5 0-2 5z" />,
    zoom: (
      <>
        <circle cx="6" cy="6" r="4.5" fill="#d3edf9" stroke="#333" />
        <path stroke="#333" strokeWidth="3" d="m10 10 5 5" />
        <path stroke="#174c99" d="M3 6h6M6 3v6" />
      </>
    ),
    normalize: (
      <>
        <path stroke="#000080" fill="none" d="M1 8h2l2-5 2 10 2-11 2 10 2-4h2" />
        <path stroke="#31812c" d="M0 1h16M0 15h16" />
      </>
    ),
    noise: (
      <>
        <path stroke="#777" fill="none" d="m0 8 1-3 1 7 2-10 2 12 2-9 2 5 1-7 2 10 2-5" />
        <path stroke="#b42626" strokeWidth="2" d="m2 15 12-14" />
      </>
    ),
    click: (
      <>
        <path stroke="#000080" fill="none" d="M0 9h5L7 1l1 13 2-5h6" />
        <path stroke="#c33" d="m10 1 5 5m0-5-5 5" />
      </>
    ),
    playAll: (<><path fill="#238329" stroke="#16581b" d="m4 1 9 5-9 5z" /><path fill="#238329" d="M2 13h12v2H2z" /></>),
    play: <path fill="#238329" stroke="#16581b" d="m4 2 10 6-10 6z" />,
    pause: <path fill="#174a96" d="M3 2h4v12H3zM10 2h4v12h-4z" />,
    stop: <path fill="#183b8f" stroke="#123066" d="M3 3h10v10H3z" />,
    start: (
      <>
        <path fill="#174a96" d="M1 2h2v12H1zM14 2 4 8l10 6z" />
      </>
    ),
    end: <path fill="#174a96" d="M13 2h2v12h-2zM2 2l10 6-10 6z" />,
    rewind: <path fill="#174a96" d="M8 3 1 8l7 5zM15 3 8 8l7 5z" />,
    forward: <path fill="#174a96" d="m1 3 7 5-7 5zM8 3l7 5-7 5z" />,
    loop: (
      <>
        <path fill="none" stroke="#26832e" strokeWidth="2" d="M2 9V4h10v8H5" />
        <path fill="#26832e" d="m4 8-4 4 4 4zM10 0l5 4-5 4z" />
      </>
    ),
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}
