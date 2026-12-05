import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Download, FileArchive, Plus, Trash2 } from 'lucide-react'
import { DATASETS, dataTools } from '@/services/data-tools.service'
import { useAuth } from '@/stores/auth.store'
import { useFormat } from '@/hooks/useFormat'
import { formatDateTime } from '@/lib/formatters'
import { Badge, Button, Card, EmptyState, PageHeader, QueryBoundary, SectionCard, TableShell } from '@/components/ui'
import type { BackupInfo } from '@/types'

/**
 * DataPage  -  "Backup & export": the owner downloads his own data.
 *   Export  = CSV files (open in Excel): one per list, or everything in one ZIP.
 *   Backup  = a full snapshot file of the hotel. Every night the server makes one automatically; the owner can make more.
 * Laravel: /api/export, /api/backups.
 */
export function DataPage() {
  const { t } = useTranslation()
  const { lang } = useFormat()
  const tenantId = useAuth((s) => s.user?.tenantId)
  const q = useQuery({ queryKey: ['backups', tenantId], queryFn: dataTools.listBackups, enabled: !!tenantId, staleTime: 0 })
  const create = useMutation({ mutationFn: dataTools.createBackup, onSuccess: async () => { await q.refetch(); toast.success(t('data.backupCreated')) } })
  const remove = useMutation({ mutationFn: (id: string) => dataTools.deleteBackup(id), onSuccess: async () => { await q.refetch() } })
  const exportAll = useMutation({ mutationFn: dataTools.exportAll, onSuccess: () => toast.success(t('data.exported')) })
  const exportOne = useMutation({ mutationFn: dataTools.exportCsv })
  const download = useMutation({ mutationFn: (b: BackupInfo) => dataTools.downloadBackup(b) })
  const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`

  return (
    <div className="space-y-5">
      <PageHeader title={t('data.title')} subtitle={t('data.subtitle')} />

      <SectionCard title={t('data.exportTitle')} subtitle={t('data.exportHint')}
        action={<Button loading={exportAll.isPending} onClick={() => exportAll.mutate()} data-testid="export-all"><FileArchive className="size-4" />{t('data.exportAll')}</Button>}>
        <div className="flex flex-wrap gap-2">
          {DATASETS.map((d) => <Button key={d} variant="secondary" onClick={() => exportOne.mutate(d)} data-testid={`export-${d}`}><Download className="size-4" />{t(`data.sets.${d}`)}</Button>)}
        </div>
      </SectionCard>

      <SectionCard title={t('data.backupTitle')} subtitle={t('data.backupHint')}
        action={<Button loading={create.isPending} onClick={() => create.mutate()} data-testid="backup-create"><Plus className="size-4" />{t('data.createBackup')}</Button>}>
        <QueryBoundary queries={[q]}>
          <Card>
            {(q.data ?? []).length === 0 ? <EmptyState title={t('data.noBackups')} /> : (
              <TableShell>
                <thead><tr><th className="th">{t('audit.when')}</th><th className="th">{t('data.kind')}</th><th className="th">{t('data.size')}</th><th className="th" /></tr></thead>
                <tbody data-testid="backup-rows">
                  {(q.data ?? []).map((b) => (
                    <tr key={b.id} className="border-t border-line">
                      <td className="td whitespace-nowrap">{formatDateTime(b.createdAt, lang)}</td>
                      <td className="td"><Badge tone={b.kind === 'manual' ? 'blue' : 'gray'}>{t(`data.kinds.${b.kind}`)}</Badge></td>
                      <td className="td">{kb(b.size)}</td>
                      <td className="td whitespace-nowrap text-end">
                        <Button variant="ghost" aria-label={t('data.download')} onClick={() => download.mutate(b)}><Download className="size-4" /></Button>
                        {b.kind !== 'before_delete' && <Button variant="ghost" aria-label={t('common.delete')} onClick={() => remove.mutate(b.id)}><Trash2 className="size-4 text-red-600" /></Button>}
                      </td>
                    </tr>))}
                </tbody>
              </TableShell>)}
          </Card>
        </QueryBoundary>
        <p className="mt-3 text-xs text-muted">{t('data.restoreNote')}</p>
      </SectionCard>
    </div>
  )
}
