from odoo import models


class StockPicking(models.Model):
    _inherit = 'stock.picking'

    def action_confirm(self):
        """Override action_confirm to auto-create quality checks"""
        res = super(StockPicking, self).action_confirm()
        for picking in self:
            picking._create_quality_checks()
        return res

    def _create_quality_checks(self):
        QualityCheck = self.env['quality.check']
        QualityPoint = self.env['quality.point']

        moves_to_create_checks = self.move_ids.filtered(lambda m: m.state != 'cancel')
        for move in moves_to_create_checks:
            points = QualityPoint.search([
                ('product_ids', 'in', move.product_id.id),
                ('picking_type_ids', 'in', self.picking_type_id.id)
            ])

            for point in points:
                existing = QualityCheck.search([
                    ('picking_id', '=', self.id),
                    ('product_id', '=', move.product_id.id),
                    ('point_id', '=', point.id)
                ], limit=1)

                if not existing:
                    qty_to_test = move.product_uom_qty * (
                        point.testing_percentage_within_lot / 100.0
                    )

                    QualityCheck.create({
                        'picking_id': self.id,
                        'product_id': move.product_id.id,
                        'point_id': point.id,
                        'qty_to_test': qty_to_test
                    })
