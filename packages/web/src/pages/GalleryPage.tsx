import { CRITICALITIES, SITUATIONS, type Turn } from "@flux/core";
import { Plus, Settings } from "lucide-react";
import { useState } from "react";
import { FormattedText } from "../documents/FormattedText.tsx";
import { cx } from "../lib/class-names.ts";
import { Page, Sheet } from "../shell/Page.tsx";
import { ActorBadge, Badge, CriticalityBadge, SituationBadge, TurnMark } from "../ui/Badge.tsx";
import { Button, IconButton } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Field, Input, Select, Switch, Textarea } from "../ui/Field.tsx";
import { Key } from "../ui/Key.tsx";
import { Dialog, Drawer } from "../ui/Overlay.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { RelativeTime } from "../ui/RelativeTime.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { showToast } from "../ui/toast-store.ts";

const COLORS = [
  ["surface", "bg-surface"],
  ["surface-raised", "bg-surface-raised"],
  ["surface-sunken", "bg-surface-sunken"],
  ["border", "bg-border"],
  ["border-strong", "bg-border-strong"],
  ["text", "bg-text"],
  ["text-muted", "bg-text-muted"],
  ["accent", "bg-accent"],
  ["actor-claude-working", "bg-actor-claude-working"],
  ["actor-claude-idle", "bg-actor-claude-idle"],
  ["actor-others", "bg-actor-others"],
  ["status-doing", "bg-status-doing"],
  ["success, status-done", "bg-success"],
  ["danger", "bg-danger"],
] as const;
const TURN_NAMES: Turn[] = ["voce", "claude_trabalhando", "claude_parado", "terceiros"];
const VARIANTS = [
  ["primary", "Principal"],
  ["secondary", "Secundário"],
  ["danger", "Perigo"],
  ["quiet", "Discreto"],
] as const;
const ROW = "flex flex-wrap items-center gap-4";
const TEXT = `## Título

Parágrafo com **destaque**, \`código\` e [link](https://example.com).

- um item
- outro item

\`\`\`
select 1;
\`\`\``;

export default function GalleryPage() {
  const [overlay, setOverlay] = useState<"dialogo" | "gaveta" | null>(null);
  const [tab, setTab] = useState("um");
  const [isOn, setOn] = useState(true);
  const [openedAt] = useState(() => new Date(Date.now() - 4 * 60_000).toISOString());
  const close = () => setOverlay(null);

  return (
    <Page title="Componentes">
      <div className="space-y-6">
        <Sheet title="De quem é a vez">
          <div className={ROW}>
            {TURN_NAMES.map((turn) => (
              <ActorBadge key={turn} turn={turn} />
            ))}
            {TURN_NAMES.map((turn) => (
              <TurnMark key={turn} turn={turn} />
            ))}
          </div>
        </Sheet>
        <Sheet title="Situação, criticidade e chaves">
          <div className={cx(ROW, "mb-4")}>
            {SITUATIONS.map((situation) => (
              <SituationBadge key={situation} situation={situation} />
            ))}
          </div>
          <div className={ROW}>
            {CRITICALITIES.map((criticality) => (
              <CriticalityBadge key={criticality} criticality={criticality} />
            ))}
            <Badge>conversa nova</Badge>
            <Badge icon={Plus}>com ícone</Badge>
            <Key to="/_ui">T-101</Key>
            <Key onClick={() => {}}>B-45</Key>
            <Key>P-7</Key>
            <RelativeTime at={openedAt} />
          </div>
        </Sheet>
        <Sheet title="Botões">
          <div className={cx(ROW, "mb-4")}>
            {VARIANTS.map(([variant, name]) => (
              <Button key={variant} variant={variant}>
                {name}
              </Button>
            ))}
            <Button icon={Plus}>Com ícone</Button>
            <Tooltip text="Dica ao passar ou focar">
              <Button>Com dica</Button>
            </Tooltip>
            <IconButton icon={Settings} label="Só ícone" tooltip />
          </div>
          <div className={ROW}>
            {VARIANTS.map(([variant, name]) => (
              <Button key={variant} variant={variant} disabled>
                {name}
              </Button>
            ))}
            <Button variant="primary" loading>
              Salvando
            </Button>
          </div>
        </Sheet>
        <Sheet title="Atalho e avisos">
          <div className={ROW}>
            <CommandLine command="/flux:seguir EP-12" />
            <CommandLine command="/flux:seguir EP-3" newConversation />
            <Button
              onClick={() =>
                showToast({
                  kind: "error",
                  message: "O plano não pode ser aprovado.",
                  next: "responda P-7.",
                })
              }
            >
              Aviso de erro
            </Button>
            <Button onClick={() => showToast({ kind: "success", message: "Alterações salvas" })}>
              Aviso de sucesso
            </Button>
            <Button onClick={() => setOverlay("dialogo")}>Abrir diálogo</Button>
            <Button onClick={() => setOverlay("gaveta")}>Abrir gaveta</Button>
          </div>
        </Sheet>
        <Sheet title="Campos">
          <div className="space-y-6">
            <Field label="Texto" hint="Uma linha de ajuda." aside="Um exemplo ao lado.">
              <Input defaultValue="valor" />
            </Field>
            <Field label="Com erro" error="A pasta não existe.">
              <Input mono defaultValue="/nada" />
            </Field>
            <Field label="Desligado" optional>
              <Input disabled defaultValue="não muda" />
            </Field>
            <Field label="Texto longo">
              <Textarea defaultValue="Várias linhas." />
            </Field>
            <Field label="Escolha">
              <Select>
                <option>Completa</option>
                <option>Simples</option>
              </Select>
            </Field>
            <Switch label="Ligar" hint="O que muda." checked={isOn} onChange={setOn} />
          </div>
        </Sheet>
        <Sheet title="Abas">
          <div>
            <Tabs
              label="Exemplo"
              current={tab}
              onChange={setTab}
              tabs={[
                { id: "um", label: "Primeira", content: <p className="py-3">Conteúdo um.</p> },
                { id: "dois", label: "Segunda", content: <p className="py-3">Conteúdo dois.</p> },
                { id: "tres", label: "Desligada", content: null, disabled: true },
              ]}
            />
          </div>
        </Sheet>
        <Sheet title="Texto, vazio e carregando">
          <div className="grid gap-8 lg:grid-cols-3">
            <FormattedText text={TEXT} />
            <EmptyState title="Nada aqui ainda" action={<Button>Uma ação</Button>}>
              <p>Diz o que fazer a seguir.</p>
            </EmptyState>
            <Skeleton />
          </div>
        </Sheet>
        <Sheet title="Cores">
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            {COLORS.map(([name, look]) => (
              <li key={name} className="text-xs">
                <span className={`block h-10 rounded-md border border-border ${look}`} />
                {name}
              </li>
            ))}
          </ul>
        </Sheet>
      </div>
      {overlay === "dialogo" && (
        <Dialog
          title="Aprovar o plano?"
          onClose={close}
          footer={
            <>
              <Button onClick={close}>Cancelar</Button>
              <Button variant="primary" onClick={close}>
                Aprovar plano
              </Button>
            </>
          }
        >
          O épico vai para Executar.
        </Dialog>
      )}
      {overlay === "gaveta" && (
        <Drawer title="T-101" onClose={close}>
          O conteúdo da tarefa entra aqui.
        </Drawer>
      )}
    </Page>
  );
}
