import { useState, useEffect } from "react";

const App = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [threshold, setThreshold] = useState(5);
  const [pending, setPending] = useState({});
  const [updatingId, setUpdatingId] = useState(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("inventory-asc");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch(`http://localhost:3000/products/low-stock?threshold=${threshold}`, {
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        setProducts(Array.isArray(data) ? data : []);
        setPending({});
        setLoading(false);
      })
      .catch(() => {
        fetch("http://localhost:3000/products", { signal: controller.signal })
          .then((res) => res.json())
          .then((all) => {
            const low = Array.isArray(all)
              ? all.filter((p) => Number(p.inventory) <= Number(threshold))
              : [];
            setProducts(low);
            setLoading(false);
          })
          .catch(() => {
            setProducts([]);
            setLoading(false);
          });
      });
    return () => controller.abort();
  }, [threshold]);

  const updateInventory = (id, value) => {
    const inventory = Number(value);
    if (!Number.isFinite(inventory) || inventory < 0) return;
    setUpdatingId(id);
    fetch("http://localhost:3000/products/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, inventory }),
    })
      .then((res) => res.json())
      .then(() => {
        setUpdatingId(null);
        setPending((p) => ({ ...p, [id]: undefined }));
        setLoading(true);
        const controller = new AbortController();
        fetch(`http://localhost:3000/products/low-stock?threshold=${threshold}`, {
          signal: controller.signal,
        })
          .then((r) => r.json())
          .then((data) => {
            setProducts(Array.isArray(data) ? data : []);
            setLoading(false);
          })
          .catch(() => {
            fetch("http://localhost:3000/products", { signal: controller.signal })
              .then((res) => res.json())
              .then((all) => {
                const low = Array.isArray(all)
                  ? all.filter((p) => Number(p.inventory) <= Number(threshold))
                  : [];
                setProducts(low);
                setLoading(false);
              })
              .catch(() => {
                setProducts([]);
                setLoading(false);
              });
          });
      })
      .catch(() => {
        setUpdatingId(null);
      });
  };

  if (loading) return <p>Loading products...</p>;

  const visibleProducts = (() => {
    const name = search.trim().toLowerCase();
    const filtered = name
      ? products.filter((p) => (p.title || "").toLowerCase().includes(name))
      : products;
    const sorted = [...filtered];
    if (sort === "inventory-asc") {
      sorted.sort((a, b) => Number(a.inventory) - Number(b.inventory));
    } else if (sort === "inventory-desc") {
      sorted.sort((a, b) => Number(b.inventory) - Number(a.inventory));
    } else if (sort === "title-asc") {
      sorted.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    } else if (sort === "title-desc") {
      sorted.sort((a, b) => (b.title || "").localeCompare(a.title || ""));
    }
    return sorted;
  })();

  return (
    <div style={{ padding: "20px", fontFamily: "Arial, sans-serif" }}>
      <h1>Low Stock Products</h1>

      <div style={{ marginBottom: 12 }}>
        <label>
          Threshold:
          <input
            type="number"
            min={0}
            value={threshold}
            onChange={(e) => {
              const n = Number(e.target.value);
              setThreshold(Number.isFinite(n) ? Math.max(0, Math.min(1000, n)) : 0);
            }}
            style={{ marginLeft: 8, width: 80 }}
          />
        </label>
      </div>

      <div style={{ marginBottom: 12, display: "flex", gap: 12 }}>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by name"
          style={{ flex: "0 0 240px", padding: 6 }}
        />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          style={{ padding: 6 }}
        >
          <option value="inventory-asc">Inventory ↑</option>
          <option value="inventory-desc">Inventory ↓</option>
          <option value="title-asc">Title A→Z</option>
          <option value="title-desc">Title Z→A</option>
        </select>
      </div>

      {visibleProducts.length === 0 ? (
        <p>All products are sufficiently stocked.</p>
      ) : (
        <ul>
          {visibleProducts.map((product) => (
            <li
              key={product.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 12,
              }}
            >
              <span style={{ flex: "0 1 auto" }}>
                {product.title} — Inventory: {product.inventory}
              </span>
              <input
                type="number"
                min={0}
                value={pending[product.id] ?? product.inventory}
                onChange={(e) =>
                  setPending((p) => ({ ...p, [product.id]: e.target.value }))
                }
                style={{ width: 100, padding: 6 }}
              />
              <button
                onClick={() =>
                  updateInventory(product.id, pending[product.id] ?? product.inventory)
                }
                disabled={updatingId === product.id}
                style={{ padding: "8px 14px" }}
              >
                {updatingId === product.id ? "Updating…" : "Update"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default App;
