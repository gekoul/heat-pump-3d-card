"""Pipeline smoke test: a bevelled block with one port. Not shipped."""
from kit import shapes

REQUIRED_NODES = ["test_block", "body", "port_a"]


def build():
    r = shapes.root("test_block")
    shapes.box("body", (0.4, 0.3, 0.5), (0, 0, 0.25), mat="enamel", bevel=0.02, parent=r)
    shapes.cylinder("stub", 0.02, 0.08, (0, -0.15 - 0.04, 0.4), rotation=(1.5708, 0, 0), mat="brass", parent=r)
    shapes.port("port_a", r, (0, -0.23, 0.4), (0, -1, 0))
    return r
