import express from "express";
const router = express.Router();

router.get("/", (req, res) => {
  res.json([
    { id: 1, name: "Product A", stock: 5 },
    { id: 2, name: "Product B", stock: 2 }
  ]);
});

export default router;
