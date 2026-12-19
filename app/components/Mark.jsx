const shapes = {
 plus:'M12 5v14M5 12h14', back:'M20 12H4m7-7-7 7 7 7', next:'m9 6 6 6-6 6',
 up:'M12 20V4m-7 7 7-7 7 7', external:'M6 18 18 6M7 6h11v11',
 edit:'m4 16 12-12 4 4L8 20l-5 1 1-5Zm10-10 4 4',
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 file:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
 folder:'M3 19V5h7l2 3h9v11zM3 11h18',
 check:'m4 12 5 5L20 6',
 people:'M4 20v-2a6 5 0 0 1 12 0v2M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4q5 3 0 6m1 4q4 1 3 6',
 note:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
 send:'M3 4l18 8-18 8 3-8zM6 12h15',
 task:'M8 5H4v16h16V5h-4M8 3h8v5H8zM8 14l3 3 5-6',
 more:'M5 12h.1M12 12h.1M19 12h.1',
 upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
 close:'m6 6 12 12M6 18 18 6'
}
export default function Mark({name}) {
 return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name==='more'?4:1.75} strokeLinecap="round" strokeLinejoin="round" style={{display:'inline-block',verticalAlign:'middle',flexShrink:0}}><path d={shapes[name]}/></svg>
}
