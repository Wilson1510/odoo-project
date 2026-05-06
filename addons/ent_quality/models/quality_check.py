from odoo import api, fields, models


class QualityCheck(models.Model):
    _name = 'quality.check'

    name = fields.Char(string='Name', compute='_compute_name', store=True)
    picking_id = fields.Many2one('stock.picking', string='Picking', ondelete='cascade', index=True)
    product_id = fields.Many2one('product.product', string='Product', required=True, index=True)
    point_id = fields.Many2one(
        'quality.point',
        string='Control Point',
        required=True,
        ondelete='restrict',
    )
    measure = fields.Float(string='Measure', digits='Product Unit of Measure')
    qty_to_test = fields.Float(
        string='Qty to Test',
        digits='Product Unit of Measure',
        help='Number of samples to test',
    )

    @api.depends('picking_id', 'product_id', 'point_id')
    def _compute_name(self):
        for rec in self:
            parts = [
                rec.picking_id.name or '',
                rec.product_id.display_name or '',
                rec.point_id.title or '',
            ]
            rec.name = ' - '.join(filter(None, parts))

    def do_measure(self):
        """
        Stub for compatibility with the enterprise call from the method.
        In Enterprise, it triggers the pass/fail logic.
        In this module, the measurement logic is already handled in quality.check.sample.
        """
        return True
