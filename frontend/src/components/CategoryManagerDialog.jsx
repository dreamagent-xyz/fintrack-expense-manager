import React, { useEffect, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
} from "./ui/tabs";
import { Loader2, Plus, Pencil, Trash2, Tag } from "lucide-react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";

const emptyForm = { name: "", type: "expense" };

export const CategoryManagerDialog = ({
    open,
    onOpenChange,
    companyId,
    initialType = "expense",
    onChanged,
}) => {
    const [tab, setTab] = useState(initialType);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [form, setForm] = useState(emptyForm);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (open) {
            setTab(initialType);
            setForm({ ...emptyForm, type: initialType });
            setEditingId(null);
            setError("");
            fetchCats(initialType);
        }
    }, [open, initialType]);

    const fetchCats = async (type = tab) => {
        if (!companyId) return;
        setLoading(true);
        try {
            const { data } = await api.get(
                `/companies/${companyId}/categories?type=${type}`,
            );
            setItems(data);
        } catch (err) {
            toast.error(formatApiError(err));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (open) fetchCats(tab);
    }, [tab]);

    const submit = async (e) => {
        e.preventDefault();
        const name = form.name.trim();
        if (!name) {
            setError("Name required.");
            return;
        }
        setSaving(true);
        setError("");
        try {
            if (editingId) {
                await api.put(`/categories/${editingId}`, { name });
                toast.success("Category updated");
            } else {
                await api.post(`/companies/${companyId}/categories`, {
                    name,
                    type: tab,
                });
                toast.success("Category added");
            }
            setForm({ ...emptyForm, type: tab });
            setEditingId(null);
            await fetchCats(tab);
            onChanged && onChanged();
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setSaving(false);
        }
    };

    const beginEdit = (c) => {
        setEditingId(c.id);
        setForm({ name: c.name, type: c.type });
        setError("");
    };

    const cancelEdit = () => {
        setEditingId(null);
        setForm({ ...emptyForm, type: tab });
        setError("");
    };

    const remove = async (c) => {
        if (!window.confirm(
            `Delete "${c.name}"? Existing transactions using it will become Uncategorized.`,
        )) return;
        try {
            await api.delete(`/categories/${c.id}`);
            toast.success("Category deleted");
            await fetchCats(tab);
            onChanged && onChanged();
        } catch (err) {
            toast.error(formatApiError(err));
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="bg-white sm:max-w-lg"
                data-testid="category-manager-dialog"
            >
                <DialogHeader>
                    <DialogTitle className="font-heading text-xl font-bold text-slate-900 flex items-center gap-2">
                        <Tag className="h-5 w-5 text-emerald-600" />
                        Manage categories
                    </DialogTitle>
                    <DialogDescription className="font-body text-slate-500">
                        Add, rename or remove categories. Deleting a category leaves
                        existing transactions as Uncategorized.
                    </DialogDescription>
                </DialogHeader>

                <Tabs value={tab} onValueChange={setTab} className="mt-2">
                    <TabsList
                        className="grid grid-cols-2 w-full bg-slate-100"
                        data-testid="category-tabs"
                    >
                        <TabsTrigger value="expense" data-testid="category-tab-expense">
                            Expense
                        </TabsTrigger>
                        <TabsTrigger value="income" data-testid="category-tab-income">
                            Income
                        </TabsTrigger>
                    </TabsList>

                    {["expense", "income"].map((t) => (
                        <TabsContent key={t} value={t} className="mt-4 space-y-3">
                            <form onSubmit={submit} className="flex gap-2">
                                <Input
                                    data-testid={`category-name-input-${t}`}
                                    value={editingId && form.type === t ? form.name : (form.type === t ? form.name : "")}
                                    onChange={(e) => setForm({ name: e.target.value, type: t })}
                                    placeholder={editingId ? "Rename category" : `Add new ${t} category…`}
                                    className="h-10"
                                />
                                <Button
                                    type="submit"
                                    disabled={saving}
                                    data-testid={`category-submit-${t}`}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white h-10"
                                >
                                    {saving ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : editingId ? (
                                        "Save"
                                    ) : (
                                        <>
                                            <Plus className="h-4 w-4 mr-1" /> Add
                                        </>
                                    )}
                                </Button>
                                {editingId && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={cancelEdit}
                                    >
                                        Cancel
                                    </Button>
                                )}
                            </form>
                            {error && form.type === t && (
                                <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 font-body">
                                    {error}
                                </div>
                            )}
                            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto scrollbar-thin">
                                {loading && items.length === 0 && (
                                    <div className="px-4 py-8 text-center text-sm text-slate-500 font-body">
                                        Loading…
                                    </div>
                                )}
                                {!loading && items.length === 0 && (
                                    <div className="px-4 py-8 text-center text-sm text-slate-500 font-body">
                                        No categories yet.
                                    </div>
                                )}
                                {items.map((c) => (
                                    <div
                                        key={c.id}
                                        className="flex items-center justify-between px-3 py-2"
                                        data-testid={`category-row-${c.id}`}
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <div className="h-2 w-2 rounded-full bg-emerald-500" />
                                            <div className="text-sm font-body text-slate-800 truncate">
                                                {c.name}
                                            </div>
                                            {c.is_default && (
                                                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                                                    default
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => beginEdit(c)}
                                                className="p-1.5 rounded hover:bg-slate-100 text-slate-500"
                                                aria-label="Edit"
                                                data-testid={`category-edit-${c.id}`}
                                            >
                                                <Pencil className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => remove(c)}
                                                className="p-1.5 rounded hover:bg-rose-50 text-rose-600"
                                                aria-label="Delete"
                                                data-testid={`category-delete-${c.id}`}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </TabsContent>
                    ))}
                </Tabs>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="category-manager-close">
                        Done
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
