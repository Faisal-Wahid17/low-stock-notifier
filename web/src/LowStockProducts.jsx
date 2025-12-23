import { useEffect, useState } from "react";

const LowStockProducts = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("http://localhost:3000/products")
      .then((res) => res.json())
      .then((data) => {
        const lowStock = data.filter((p) => p.inventory <= 5);
        setProducts(lowStock);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setLoading(false);
      });
  }, []);


  if (loading) return <p>Loading...</p>;

  return (
    <div>
      <h2>Low Stock Products</h2>
      {products.length === 0 ? (
        <p>No low-stock products!</p>
      ) : (
        <ul>
          {products.map(product => (
            <li key={product.id}>
              {product.title} - Inventory: {product.inventory}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default LowStockProducts;
