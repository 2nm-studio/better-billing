import {Button} from '@/components/ui/button'
"use client"

import * as React from "react"
import { X } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import "./app-dialog.css"

// Modale unique de l'app (Dialog shadcn, base) : en-tête fixe, corps défilant, pied fixe.
// Remplace les <dialog> natifs, qui se fermaient dès qu'un Popover (sélecteur de date) s'ouvrait dedans.
export function AppDialog({ open, onClose, title, onSubmit, noValidate, footer, className, children, ...rest }: any) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent showCloseButton={false} aria-label={title} className={`app-dialog ${className ?? ""}`} {...rest}>
        <form noValidate={noValidate} className="app-dialog-form" onSubmit={onSubmit}>
          <header className="app-dialog-head">
            <DialogTitle>{title}</DialogTitle>
            <Button variant="ghost" size="icon" data-od-id="dialog-close" type="button" onClick={onClose} aria-label="Fermer">
              <X />
            </Button>
          </header>
          <div className="form-body">{children}</div>
          {footer && <div className="app-dialog-foot">{footer}</div>}
        </form>
      </DialogContent>
    </Dialog>
  )
}
