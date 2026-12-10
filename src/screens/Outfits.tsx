export default function Outfits() {
  return (
    <>
      <header className="screen-head">
        <h1>Outfits</h1>
      </header>
      <button className="button primary" disabled aria-describedby="outfits-soon">
        Create new outfit
      </button>
      <h2 className="section-title">Saved outfits</h2>
      <p id="outfits-soon" className="placeholder">
        Outfit suggestions arrive in Milestone 4. Saved outfits will show here.
      </p>
    </>
  );
}
