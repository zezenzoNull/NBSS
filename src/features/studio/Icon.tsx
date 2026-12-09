export type IconName =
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
