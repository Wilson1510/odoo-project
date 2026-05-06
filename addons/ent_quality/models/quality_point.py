from odoo import fields, models


class QualityPoint(models.Model):
    _name = 'quality.point'

    title = fields.Char(string='Title', required=True)
    product_ids = fields.Many2many('product.product', string='Products')
    picking_type_ids = fields.Many2many('stock.picking.type', string='Operation Types')
    tolerance_min = fields.Float(string='Tolerance Min', digits='Product Unit of Measure')
    tolerance_max = fields.Float(string='Tolerance Max', digits='Product Unit of Measure')
    norm_unit = fields.Char(string='Norm Unit', help='Tolerance unit (e.g., mm, gr)')
    testing_percentage_within_lot = fields.Float(
        string='Testing Percentage (%)',
        default=100.0,
        help='Percentage of lot to test (for minimum samples calculation)'
    )
