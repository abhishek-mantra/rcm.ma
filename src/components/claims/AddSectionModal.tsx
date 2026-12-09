import { useState } from "react";
import { Button, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal } from "../../kit";
import { createSection } from "../../data/registry";
import { toast } from "../ui";

export default function AddSectionModal({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    const s = createSection({ title, description: description.trim() || undefined });
    if (!s) return setErr("Section name is required.");
    toast(`Section "${s.title}" added`);
    onClose();
  };
  return (
    <Modal isOpen onClose={onClose} title="Add Section" maxWidth="md-plus"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Add Section</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div>
          <label className={FIELD_LABEL}>Section name<span className="ml-0.5 text-red-500">*</span></label>
          <div className={INPUT_BOX}><input autoFocus className={INPUT_TEXT} value={title} onChange={(e) => { setTitle(e.target.value); setErr(null); }} placeholder="e.g. Appeal details" /></div>
          {err && <p className="mt-1 text-[11px] text-red-500">{err}</p>}
        </div>
        <div>
          <label className={FIELD_LABEL}>Description</label>
          <div className={`${INPUT_BOX} items-start`}><textarea rows={3} className={`${INPUT_TEXT} resize-none`} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" /></div>
        </div>
        <p className="text-[11px] text-slate-400">The section appears on every claim.</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
