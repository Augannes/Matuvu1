class BusinessError(Exception):
    """A business rule violation. ``code`` is a translation key shown to the user."""

    def __init__(self, code: str, status: int = 400, **params):
        super().__init__(code)
        self.code = code
        self.status = status
        self.params = params
