"""Request-scoped mode; never mutate operator settings during a request."""

from contextvars import ContextVar

from config import settings as operator_settings

request_settings = ContextVar("request_settings", default=None)


class RuntimeSettings:
    def __getattr__(self, name):
        return getattr(request_settings.get() or operator_settings, name)

    def __setattr__(self, name, value):
        setattr(operator_settings, name, value)


settings = RuntimeSettings()


def mode_settings(demo):
    # Preserve the operator's existing journal; the alternate mode has its own store.
    directory = operator_settings.data_dir
    alternate = demo != operator_settings.demo
    if alternate:
        directory = directory / ("demo" if demo else "market")
    return operator_settings.model_copy(
        update={
            "demo": demo,
            "data_dir": directory,
            # Background jobs are configured at process startup, not per browser.
            "training_enabled": operator_settings.training_enabled and not alternate,
        }
    )
