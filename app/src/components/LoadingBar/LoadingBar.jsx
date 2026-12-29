import "./LoadingBar.css";

// A thin bar across the top of the window while something loads. It waits a
// moment before showing, so quick loads don't flash.
export default function LoadingBar() {
  return (
    <div className="loading-bar" role="progressbar" aria-label="Loading">
      <span />
    </div>
  );
}
