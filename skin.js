// presentation only: fills the slider track up to the thumb
const ranges = document.querySelectorAll('input[type="range"]');
const paint = (r) => {
  const min = parseFloat(r.min || "0");
  const max = parseFloat(r.max || "100");
  const v = parseFloat(r.value);
  const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
  r.style.setProperty("--fill", pct.toFixed(2) + "%");
};
ranges.forEach((r) => {
  paint(r);
  r.addEventListener("input", () => paint(r));
  r.addEventListener("change", () => paint(r));
});
