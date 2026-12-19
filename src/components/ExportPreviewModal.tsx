import { useEffect, useState } from 'react'
import { Copy, Download, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { filter, isEmpty, map } from 'lodash'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '#/components/ui/dialog'
import { Button } from '#/components/ui/button'
import { Switch } from '#/components/ui/switch'
import {
  type AutomationExportMatch,
  automationExportFilename,
  buildAutomationMarkdown,
} from '#/lib/automationExport'

export interface ExportableMatch extends AutomationExportMatch {
  id: string
  exported_at: string | null
}

interface ExportPreviewModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  matches: ExportableMatch[]
  includeAtsResume: boolean
  // Called with the ids in the export once it's downloaded or copied, so they can be marked
  // exported
  onExported: (matchIds: string[]) => void
  isMarking: boolean
}

function downloadMarkdown(markdown: string, filename: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // Revoked on the next tick: some browsers start the download after click() returns
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export default function ExportPreviewModal({
  open,
  onOpenChange,
  matches,
  includeAtsResume,
  onExported,
  isMarking,
}: ExportPreviewModalProps) {
  const [includeExported, setIncludeExported] = useState(false)
  // The ids that were on the clipboard, held while the user decides whether that was an export
  const [copiedIds, setCopiedIds] = useState<string[] | null>(null)

  // Re-exporting is opt-in each time, so the agent never gets a repeat by accident
  useEffect(() => {
    if (open) {
      setIncludeExported(false)
      setCopiedIds(null)
    }
  }, [open])

  const exportMatches = includeExported ? matches : filter(matches, (m) => !m.exported_at)
  const exportedCount = matches.length - filter(matches, (m) => !m.exported_at).length
  const markdown = buildAutomationMarkdown(exportMatches, includeAtsResume)

  const handleDownload = () => {
    downloadMarkdown(markdown, automationExportFilename())
    onExported(map(exportMatches, 'id'))
  }

  // A copy may just be for a look, so the user chooses whether it counts as an export
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown)
    } catch {
      toast.error('Couldn\'t copy to the clipboard', { description: 'Download the file instead.' })
      return
    }
    setCopiedIds(map(exportMatches, 'id'))
  }

  const handleConfirmCopyExport = () => {
    if (copiedIds) {
      onExported(copiedIds)
    }
    setCopiedIds(null)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[90vh] w-[90vw] sm:!max-w-3xl flex-col gap-0 overflow-hidden p-0"
        showCloseButton={false}
      >
        <DialogHeader className="flex flex-row items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle className="truncate text-sm font-semibold">Export for your AI agent</DialogTitle>
            <p className="truncate text-xs text-muted-foreground">
              {exportMatches.length} job{exportMatches.length === 1 ? '' : 's'} in this file
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={isEmpty(exportMatches) || isMarking}
            >
              <Copy size={12} />
              Copy
            </Button>
            <Button
              size="sm"
              onClick={handleDownload}
              disabled={isEmpty(exportMatches) || isMarking}
            >
              {isMarking ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
              Download .md
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => onOpenChange(false)}>
              <X size={14} />
            </Button>
          </div>
        </DialogHeader>
        {exportedCount > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-2.5">
            <label htmlFor="include-exported" className="cursor-pointer text-xs text-muted-foreground">
              Include already exported
              <span className="ml-1.5 font-mono text-[0.625rem] opacity-70">{exportedCount}</span>
            </label>
            <Switch id="include-exported" size="sm" checked={includeExported} onCheckedChange={setIncludeExported} />
          </div>
        )}
        <div className="flex-1 overflow-y-auto bg-muted/30 px-5 py-4">
          {isEmpty(exportMatches) ? (
            <p className="py-12 text-center text-xs text-muted-foreground">
              Every job here was already exported. Turn on "Include already exported" to export them again.
            </p>
          ) : (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground">
              {markdown}
            </pre>
          )}
        </div>
      </DialogContent>
      <Dialog open={copiedIds !== null} onOpenChange={(isOpen) => !isOpen && setCopiedIds(null)}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Copied to clipboard</DialogTitle>
            <DialogDescription>
              Mark {copiedIds?.length} job{copiedIds?.length === 1 ? '' : 's'} as exported? Exported jobs are left out of
              your next export unless you include them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCopiedIds(null)}>
              Not now
            </Button>
            <Button onClick={handleConfirmCopyExport}>Mark exported</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}
