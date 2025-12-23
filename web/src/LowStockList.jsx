import { useState, useEffect } from "react";

const LowStockList = () => {
  const [products, setProducts] = useState([]);

  useEffect(() => {
    fetch("http://localhost:3000/products/low-stock")
      .then((res) => res.json())
      .then((data) => setProducts(Array.isArray(data) ? data : []))
      .catch(() => setProducts([]));
  }, []);

  return (
    <ul>
      {products.map((product) => (
        <li key={product.id}>
          {product.title} — Inventory: {product.inventory}
        </li>
      ))}
    </ul>
  );
};

export default LowStockList;
