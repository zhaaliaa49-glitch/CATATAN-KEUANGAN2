
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GoogleGenAI, Type } from '@google/genai';
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import ReactDOM from 'react-dom/client';

import { Transaction } from './types';
import { generateId } from './utils';

import DottedGlowBackground from './components/DottedGlowBackground';
import { 
    ThinkingIcon, 
    SparklesIcon, 
    ArrowUpIcon, 
    GridIcon
} from './components/Icons';

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function App() {
  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    const saved = localStorage.getItem('citul_ledger_v1');
    return saved ? JSON.parse(saved) : [];
  });
  
  const [inputValue, setInputValue] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  
  // Edit State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<Transaction>>({});
  
  const placeholders = [
      "Mba Isah: Pesan 10 Citul 1500",
      "Mas Budi: Citul 2000 beli 5",
      "Setoran sore ini 150.000",
      "Mba Yani: Naget 2000 beli 3",
      "Pesan citul 2000 sebanyak 20 biji",
      "Naget-nagetan mix 10rb",
      "Setoran awal 50rb"
  ];

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
      localStorage.setItem('citul_ledger_v1', JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
      inputRef.current?.focus();
      const interval = setInterval(() => {
          setPlaceholderIndex(prev => (prev + 1) % placeholders.length);
      }, 4500);
      return () => clearInterval(interval);
  }, []);

  const stats = useMemo(() => {
      const salesTransactions = transactions.filter(t => t.type === 'sale');
      const grandTotal = salesTransactions.reduce((sum, t) => sum + t.total, 0);
      const totalSudahSetor = salesTransactions
        .filter(t => t.setoranStatus === 'sudah')
        .reduce((sum, t) => sum + t.total, 0);
      const totalBelumSetor = salesTransactions
        .filter(t => t.setoranStatus === 'belum')
        .reduce((sum, t) => sum + t.total, 0);
      const totalSetoranFisik = transactions.reduce((sum, t) => sum + t.setoran, 0);
      
      return { grandTotal, totalSudahSetor, totalBelumSetor, totalSetoranFisik };
  }, [transactions]);

  const handleSendMessage = useCallback(async (customPrompt?: string) => {
    const textToProcess = customPrompt || inputValue.trim();
    if (!textToProcess || isLoading) return;

    setIsLoading(true);
    if (!customPrompt) setInputValue('');

    try {
        const apiKey = process.env.API_KEY;
        if (!apiKey) throw new Error("API_KEY not found");
        const ai = new GoogleGenAI({ apiKey });

        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: [{ 
                role: 'user', 
                parts: [{ 
                    text: `Analyze this bookkeeping text for "Citul & Naget-nagetan" business: "${textToProcess}".
                    Identify if it's a "sale" (penjualan) or "deposit" (setoran).
                    Fields needed: customerName, productType (e.g. "1500", "2000", "Naget", or "Lainnya"), price (unit price), quantity, setoran (amount if deposit), type.
                    If it says "Naget", set productType to "Naget".
                    Return ONLY a JSON object matching these fields. If a field is missing, use reasonable defaults. If it's a setoran, price and quantity can be 0.` 
                }] 
            }],
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        customerName: { type: Type.STRING },
                        productType: { type: Type.STRING },
                        price: { type: Type.NUMBER },
                        quantity: { type: Type.NUMBER },
                        setoran: { type: Type.NUMBER },
                        type: { type: Type.STRING, enum: ['sale', 'deposit'] }
                    },
                    required: ["customerName", "productType", "price", "quantity", "setoran", "type"]
                }
            }
        });

        const data = JSON.parse(response.text);
        const now = new Date();
        const newTx: Transaction = {
            id: generateId(),
            customerName: data.customerName || (data.type === 'deposit' ? 'Setoran' : 'Umum'),
            productType: data.productType,
            price: data.price,
            quantity: data.quantity,
            total: data.price * data.quantity,
            setoran: data.setoran,
            type: data.type,
            timestamp: now.getTime(),
            day: DAYS[now.getDay()],
            signed: false,
            setoranStatus: data.type === 'deposit' ? 'sudah' : 'belum'
        };

        setTransactions(prev => [newTx, ...prev]);
    } catch (e) {
        console.error("AI Logging Error:", e);
    } finally {
        setIsLoading(false);
        // On mobile, blur to close keyboard unless explicitly focused
        if (window.innerWidth > 768) {
            inputRef.current?.focus();
        }
    }
  }, [inputValue, isLoading]);

  const toggleSign = (id: string) => {
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, signed: !t.signed } : t));
  };

  const toggleSetoranStatus = (id: string) => {
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, setoranStatus: t.setoranStatus === 'sudah' ? 'belum' : 'sudah' } : t));
  };

  const startEditing = (tx: Transaction) => {
      setEditingId(tx.id);
      setEditForm({ ...tx });
  };

  const cancelEditing = () => {
      setEditingId(null);
      setEditForm({});
  };

  const saveEdit = () => {
      if (!editingId) return;
      const updatedTotal = (editForm.price || 0) * (editForm.quantity || 0);
      
      setTransactions(prev => prev.map(t => t.id === editingId ? { 
          ...t, 
          ...editForm, 
          total: updatedTotal 
      } as Transaction : t));
      
      setEditingId(null);
      setEditForm({});
  };

  const handleEditChange = (field: keyof Transaction, value: any) => {
      setEditForm(prev => {
          const updated = { ...prev, [field]: value };
          // Auto-calculate day if timestamp changes
          if (field === 'timestamp') {
              const d = new Date(value);
              updated.day = DAYS[d.getDay()];
          }
          return updated;
      });
  };

  const removeTransaction = (id: string) => {
      if (confirm('Hapus catatan ini?')) {
          setTransactions(prev => prev.filter(t => t.id !== id));
      }
  };

  const formatIDR = (val: number) => {
      return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
  };

  return (
    <div className="immersive-app citul-theme">
        <DottedGlowBackground 
            gap={40} 
            radius={1.5} 
            color="rgba(255, 107, 107, 0.05)" 
            glowColor="rgba(255, 107, 107, 0.15)" 
            speedScale={0.2} 
        />

        <header className="finance-header">
            <div className="brand">
                <div className="brand-icon"><SparklesIcon /></div>
                <div>
                    <h1>Citul Mba Isah</h1>
                    <span className="subtitle">Buku Kas Digital</span>
                </div>
            </div>
            <div className="summary-pills">
                <div className="pill">
                    <span className="label">Omset</span>
                    <span className="value">{formatIDR(stats.grandTotal)}</span>
                </div>
                <div className="pill success">
                    <span className="label">Sudah</span>
                    <span className="value">{formatIDR(stats.totalSudahSetor)}</span>
                </div>
                <div className="pill danger">
                    <span className="label">Belum</span>
                    <span className="value">{formatIDR(stats.totalBelumSetor)}</span>
                </div>
            </div>
        </header>

        <main className="finance-layout">
            <div className="quick-actions">
                <button onClick={() => handleSendMessage("Pesan Citul 1500")} disabled={isLoading}>+ Citul 1500</button>
                <button onClick={() => handleSendMessage("Pesan Citul 2000")} disabled={isLoading}>+ Citul 2000</button>
                <button className="naget-btn" onClick={() => handleSendMessage("Pesan Naget")} disabled={isLoading}>+ Naget</button>
                <button className="setoran-btn" onClick={() => handleSendMessage("Setoran")} disabled={isLoading}>+ Setoran</button>
            </div>

            <section className="ledger-table-container">
                <table className="ledger-table">
                    <thead>
                        <tr>
                            <th>Tgl</th>
                            <th>Nama</th>
                            <th>Produk</th>
                            <th>Harga</th>
                            <th>Qty</th>
                            <th>Total</th>
                            <th>Setoran</th>
                            <th>Status</th>
                            <th>TTD</th>
                            <th>Opsi</th>
                        </tr>
                    </thead>
                    <tbody>
                        {transactions.length === 0 ? (
                            <tr>
                                <td colSpan={10} className="empty-state">
                                    <GridIcon />
                                    <p>Belum ada catatan hari ini.</p>
                                </td>
                            </tr>
                        ) : (
                            transactions.map(tx => {
                                const isEditing = editingId === tx.id;
                                
                                if (isEditing) {
                                    return (
                                        <tr key={tx.id} className="edit-row">
                                            <td>
                                                <input 
                                                    type="date" 
                                                    className="inline-input date-input"
                                                    value={new Date(editForm.timestamp || Date.now()).toISOString().split('T')[0]} 
                                                    onChange={(e) => handleEditChange('timestamp', new Date(e.target.value).getTime())}
                                                />
                                                <span className="day-display">{editForm.day}</span>
                                            </td>
                                            <td>
                                                <input 
                                                    className="inline-input"
                                                    value={editForm.customerName}
                                                    onChange={(e) => handleEditChange('customerName', e.target.value)}
                                                />
                                            </td>
                                            <td>
                                                <input 
                                                    className="inline-input"
                                                    value={editForm.productType}
                                                    onChange={(e) => handleEditChange('productType', e.target.value)}
                                                />
                                            </td>
                                            <td>
                                                <input 
                                                    type="number"
                                                    className="inline-input"
                                                    value={editForm.price}
                                                    onChange={(e) => handleEditChange('price', Number(e.target.value))}
                                                />
                                            </td>
                                            <td>
                                                <input 
                                                    type="number"
                                                    className="inline-input"
                                                    value={editForm.quantity}
                                                    onChange={(e) => handleEditChange('quantity', Number(e.target.value))}
                                                />
                                            </td>
                                            <td className="total-cell">
                                                {formatIDR((editForm.price || 0) * (editForm.quantity || 0))}
                                            </td>
                                            <td>
                                                <input 
                                                    type="number"
                                                    className="inline-input"
                                                    value={editForm.setoran}
                                                    onChange={(e) => handleEditChange('setoran', Number(e.target.value))}
                                                />
                                            </td>
                                            <td>-</td>
                                            <td>-</td>
                                            <td className="action-cells">
                                                <button className="save-btn" onClick={saveEdit}>OK</button>
                                                <button className="cancel-btn" onClick={cancelEditing}>X</button>
                                            </td>
                                        </tr>
                                    );
                                }

                                return (
                                    <tr key={tx.id} className={tx.type}>
                                        <td className="date-col">
                                            <span className="day-tag">{tx.day}</span>
                                            <span className="date-sub">{new Date(tx.timestamp).toLocaleDateString('id-ID', {day:'2-digit', month:'2-digit'})}</span>
                                        </td>
                                        <td className="name-col">{tx.customerName}</td>
                                        <td>{tx.productType}</td>
                                        <td>{tx.price > 0 ? formatIDR(tx.price) : '-'}</td>
                                        <td>{tx.quantity > 0 ? tx.quantity : '-'}</td>
                                        <td className="total-cell">{tx.total > 0 ? formatIDR(tx.total) : '-'}</td>
                                        <td className="setoran-cell">{tx.setoran > 0 ? formatIDR(tx.setoran) : '-'}</td>
                                        <td>
                                            <button 
                                                className={`status-btn ${tx.setoranStatus}`}
                                                onClick={() => toggleSetoranStatus(tx.id)}
                                            >
                                                {tx.setoranStatus === 'sudah' ? 'SUDAH' : 'BELUM'}
                                            </button>
                                        </td>
                                        <td>
                                            <button 
                                                className={`sign-btn ${tx.signed ? 'signed' : ''}`}
                                                onClick={() => toggleSign(tx.id)}
                                            >
                                                {tx.signed ? '✓' : 'TTD'}
                                            </button>
                                        </td>
                                        <td className="action-cells">
                                            <button className="edit-mini" onClick={() => startEditing(tx)}>✎</button>
                                            <button className="delete-mini" onClick={() => removeTransaction(tx.id)}>&times;</button>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                    {transactions.length > 0 && (
                        <tfoot>
                            <tr>
                                <td colSpan={5} style={{textAlign:'right', paddingRight:'10px'}}>TOTAL:</td>
                                <td className="grand-total">{formatIDR(stats.grandTotal)}</td>
                                <td className="grand-total-setoran">{formatIDR(stats.totalSetoranFisik)}</td>
                                <td colSpan={3}>
                                   <div className="footer-stats">
                                      <span className="stat-sm green">S:{formatIDR(stats.totalSudahSetor)}</span>
                                      <span className="stat-sm red">B:{formatIDR(stats.totalBelumSetor)}</span>
                                   </div>
                                </td>
                            </tr>
                        </tfoot>
                    )}
                </table>
            </section>
        </main>

        <div className="floating-input-container">
            <div className={`input-wrapper ${isLoading ? 'loading' : ''}`}>
                {!inputValue && !isLoading && (
                    <div className="animated-placeholder">
                        <span className="placeholder-text">{placeholders[placeholderIndex]}</span>
                    </div>
                )}
                <input 
                    ref={inputRef}
                    type="text" 
                    value={inputValue} 
                    onChange={(e) => setInputValue(e.target.value)} 
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()} 
                    disabled={isLoading} 
                    placeholder=" "
                />
                <button className="send-button" onClick={() => handleSendMessage()} disabled={isLoading || !inputValue.trim()}>
                    {isLoading ? <ThinkingIcon /> : <ArrowUpIcon />}
                </button>
            </div>
        </div>
    </div>
  );
}

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<App />);
}
