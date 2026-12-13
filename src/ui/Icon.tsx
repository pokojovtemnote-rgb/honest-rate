const paths = {
  zoomIn:
    "M15 8.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M13 13l5 5M5.5 8.5h6M8.5 5.5v6",
  zoomOut: "M15 8.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M13 13l5 5M5.5 8.5h6",
  close: "M4 4l12 12M4 16L16 4",
  minus: "M4 10h12",
  arrow: "M3 10h14m-5-5 5 5-5 5",
  next: "M7 5l5 5-5 5",
  refresh: "M17 8a7 7 0 1 0-.3 5M17 3v5h-5",
  info: "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M10 9v5M10 6v.2",
  spinner: "M18 10a8 8 0 1 1-8-8",
  logo: "M3 4v4q0 3 3 3h7M12 17V4h3q3 0 3 3.5T15 11h-3",
  check: "M3 10l5 5 9-10",
  open: "M10 4H4v12h12v-6m-7 1 8-8m-6 0h6v6",
  eye: "M1 10Q10-3 19 10Q10 23 1 10M13 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hide: "M3 3l14 14m-12-11-4 4q5 7 12 5M8 4q6-1 11 6l-3 3",
  star: "m10 2 2.4 5 5.6.8-4 4 .9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-4L7.6 7Z",
  photo: "M2 5h4l2-2h4l2 2h4v11H2ZM13 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  down: "M4 7l6 6 6-6",
  stop: "M5 5h10v10H5Z",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      className={name}
      width="16"
      height="16"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
