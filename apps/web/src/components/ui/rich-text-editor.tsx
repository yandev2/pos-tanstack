import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Heading3, Italic, List, ListOrdered, Quote, Redo2, Undo2 } from 'lucide-react';
import { useEffect } from 'react';
import { cn } from '@/lib/utils';

export interface RichTextEditorProps {
  readonly value: string;
  readonly onChange: (html: string) => void;
  readonly placeholder?: string;
  readonly ariaLabel?: string;
  readonly minHeightClassName?: string;
  readonly disabled?: boolean;
  readonly className?: string;
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Tulis konten di sini...',
  ariaLabel,
  minHeightClassName = 'min-h-[110px]',
  disabled = false,
  className,
}: RichTextEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4] },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: value || '',
    onUpdate: ({ editor: instance }) => {
      const html = instance.getHTML();
      const empty = instance.isEmpty;
      onChange(empty ? '' : html);
    },
    editorProps: {
      attributes: {
        ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
        class: cn(
          'tiptap rich-content w-full px-3 py-2 text-xs text-foreground focus:outline-none',
          minHeightClassName,
        ),
      },
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor) return;
    const incoming = value || '';
    const current = editor.isEmpty ? '' : editor.getHTML();
    if (incoming !== current) {
      editor.commands.setContent(incoming, { emitUpdate: false });
    }
  }, [editor, value]);

  const btnClass = (active: boolean) =>
    cn(
      'inline-flex h-7 w-7 items-center justify-center rounded-md text-xs transition-colors disabled:opacity-40',
      active
        ? 'bg-primary/15 text-primary font-semibold'
        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
    );

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-input bg-background transition-shadow focus-within:ring-2 focus-within:ring-ring',
        disabled && 'opacity-60',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 px-2 py-1">
        <button
          type="button"
          title="Tebal (Bold)"
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={btnClass(Boolean(editor?.isActive('bold')))}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Miring (Italic)"
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={btnClass(Boolean(editor?.isActive('italic')))}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Subjudul (H3)"
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          className={btnClass(Boolean(editor?.isActive('heading', { level: 3 })))}
        >
          <Heading3 className="h-3.5 w-3.5" />
        </button>
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <button
          type="button"
          title="Daftar Poin (Bullet)"
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          className={btnClass(Boolean(editor?.isActive('bulletList')))}
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Daftar Bernomor"
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          className={btnClass(Boolean(editor?.isActive('orderedList')))}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Kutipan"
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          className={btnClass(Boolean(editor?.isActive('blockquote')))}
        >
          <Quote className="h-3.5 w-3.5" />
        </button>
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <button
          type="button"
          title="Urungkan (Undo)"
          disabled={disabled || !editor || !editor.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
          className={btnClass(false)}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Ulangi (Redo)"
          disabled={disabled || !editor || !editor.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
          className={btnClass(false)}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
