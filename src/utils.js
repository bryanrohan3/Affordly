import taxRates from "./taxRates.json";

export function calcNetAnnual(gross, country) {
  const rate = taxRates[country] ?? 0.25;
  return gross * (1 - rate);
}

export function calcExpenses(c) {
  return (
    (c.avgRent || 0) +
    (c.utilities || 0) +
    (c.groceries || 0) +
    (c.transport || 0)
  );
}

export function affordability(netMonthly, expenses) {
  const ratio = netMonthly / expenses;
  if (ratio >= 1.2) return "comfortable";
  if (ratio >= 0.9) return "tight";
  return "unlivable";
}
