import express from "express";
import cors from "cors";

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// Sample products
let products = [
  { id: 1, title: "Product A", inventory: 3 },
  { id: 2, title: "Product B", inventory: 10 },
  { id: 3, title: "Product C", inventory: 2 }
];

// Get all products
app.get("/products", (req, res) => {
  res.json(products);
});

// Get low stock products (using threshold query)
app.get("/products/low-stock", (req, res) => {
  let threshold = parseInt(req.query.threshold, 10);
  if (isNaN(threshold)) threshold = 5; // default threshold

  const lowStock = products.filter((p) => p.inventory <= threshold);
  res.json(lowStock);
});

// Update inventory
app.post("/products/update", (req, res) => {
  const { id, inventory } = req.body;
  const product = products.find((p) => p.id === id);
  if (product) product.inventory = inventory;
  res.json({ success: true, product });
});

app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
});
