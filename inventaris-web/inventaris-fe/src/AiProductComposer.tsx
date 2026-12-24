import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import type { ParsedProduct } from "./types";

interface AiProductComposerProps {
  onParsed: (draft: ParsedProduct) => void;
}

function AiProductComposer({ onParsed }: AiProductComposerProps) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (text.trim().length < 3) return;

    setLoading(true);
    setError(null);
    try {
      const draft = await api.parseProduct(text.trim());
      onParsed(draft);
      setText("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memproses dengan AI",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="card">
      <h2>Isi Form Produk dengan AI</h2>
      <form className="ai-form" onSubmit={handleSubmit}>
        <label>
          Deskripsi Produk (Bahasa Natural)
          <textarea
            rows={2}
            placeholder="Contoh: Teh Botol Sosro 450ml, SKU TBS-450, harga 6000, stok 24, batas minimum 5, kategori Minuman"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {error && (
          <div className="error" role="alert">
            <span>{error}</span>
          </div>
        )}
        <div className="row">
          <button type="submit" disabled={loading || text.trim().length < 3}>
            {loading ? "Memproses..." : "Buat Draft dengan AI"}
          </button>
        </div>
      </form>
    </section>
  );
}

export default AiProductComposer;
