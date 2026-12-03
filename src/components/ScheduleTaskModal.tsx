import React, { useEffect, useState } from 'react';
import { Clock, Trash2 } from 'lucide-react';
import { Badge, Button, Dialog, Field, Icon, Input, SegmentedControl } from './ui';
import { type TaskItem } from '../types';
import { computeNextRunLocally, fetchScheduleHistory, type ScheduledJob, type ScheduleHistoryEntry } from '../lib/taskScheduler';

interface ScheduleTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskItem;
  existingJob?: ScheduledJob;
  onSchedule: (taskId: string | number, scheduledIso: string, cronExpr?: string) => void;
  onCancelSchedule?: (taskId: string | number) => void;
}

export const ScheduleTaskModal: React.FC<ScheduleTaskModalProps> = ({
  isOpen,
  onClose,
  task,
  existingJob,
  onSchedule,
  onCancelSchedule,
}) => {
  // Initialize default date/time (e.g. 1 hour from now or existing scheduled time)
  const defaultDateTime = () => {
    if (existingJob?.scheduledTime) {
      const d = new Date(existingJob.scheduledTime);
      if (!isNaN(d.getTime())) {
        const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
        return local.toISOString().slice(0, 16);
      }
    }
    const d = new Date(Date.now() + 60 * 60 * 1000);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  };

  const [dateTime, setDateTime] = useState<string>(defaultDateTime);
  const [repeatType, setRepeatType] = useState<'once' | 'hourly' | 'daily' | 'weekly' | 'cron'>(
    existingJob?.cronExpression ? 'cron' : 'once'
  );
  const [customCron, setCustomCron] = useState<string>(existingJob?.cronExpression || '0 9 * * 1-5');
  const [history, setHistory] = useState<ScheduleHistoryEntry[]>([]);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    void fetchScheduleHistory(String(task.id)).then((entries) => setHistory(entries.slice(0, 5)));
  }, [isOpen, task.id]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateTime && repeatType !== 'cron') {
      setError('Pick a date and time.');
      return;
    }

    let cronExpr: string | undefined = undefined;
    let scheduledDate = dateTime ? new Date(dateTime) : new Date();

    if (repeatType === 'cron') {
      const expr = customCron.trim();
      const nextIso = computeNextRunLocally(expr, new Date());
      if (!nextIso) {
        setError('Enter a valid 5-field cron expression (e.g. 0 9 * * 1-5).');
        return;
      }
      cronExpr = expr;
      scheduledDate = new Date(nextIso);
    } else {
      if (isNaN(scheduledDate.getTime())) {
        setError('That date isn’t valid.');
        return;
      }
      const now = new Date();
      if (scheduledDate.getTime() <= now.getTime()) {
        setError('Pick a time in the future.');
        return;
      }
      const min = scheduledDate.getMinutes();
      const hour = scheduledDate.getHours();
      const dayOfWeek = scheduledDate.getDay();
      if (repeatType === 'hourly') cronExpr = `${min} * * * *`;
      else if (repeatType === 'daily') cronExpr = `${min} ${hour} * * *`;
      else if (repeatType === 'weekly') cronExpr = `${min} ${hour} * * ${dayOfWeek}`;
    }

    onSchedule(task.id, scheduledDate.toISOString(), cronExpr);
    onClose();
  };

  const handleRemove = () => {
    if (onCancelSchedule) {
      onCancelSchedule(task.id);
    }
    onClose();
  };

  // Quick preset helpers
  const setPreset = (minutesAhead: number) => {
    const d = new Date(Date.now() + minutesAhead * 60 * 1000);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    setDateTime(local.toISOString().slice(0, 16));
    setError('');
  };

  const formId = `schedule-task-${String(task.id)}`;

  return (
    <Dialog
      title={existingJob ? 'Change schedule' : 'Schedule this task'}
      description="Pick when the task runs on its own."
      onClose={onClose}
      width={460}
      footer={
        <>
          {existingJob && (
            <Button variant="danger" size="lg" icon={Trash2} onClick={handleRemove} title="Cancel the scheduled run">
              Remove schedule
            </Button>
          )}
          <span className="eg-spacer" />
          <Button variant="ghost" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" type="submit" form={formId}>
            {existingJob ? 'Update schedule' : 'Schedule'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div className="eg-hstack" style={{ minWidth: 0 }}>
          <span className="eg-mono" style={{ fontSize: 'calc(11px * var(--type-scale))', lineHeight: 'calc(16px * var(--type-scale))', color: 'var(--ink-subtle)' }}>
            #{task.listIndex ?? task.id}
          </span>
          <span
            style={{ color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={task.title}
          >
            {task.title}
          </span>
        </div>

        {repeatType !== 'cron' && (
          <>
            <div className="eg-field">
              <span className="eg-field-label">Quick picks</span>
              <div className="eg-hstack" style={{ flexWrap: 'wrap', gap: 'var(--space-1)' }}>
                <Button size="sm" onClick={() => setPreset(15)}>In 15 min</Button>
                <Button size="sm" onClick={() => setPreset(60)}>In 1 hour</Button>
                <Button size="sm" onClick={() => setPreset(180)}>In 3 hours</Button>
                <Button size="sm" onClick={() => setPreset(1440)}>Tomorrow</Button>
              </div>
            </div>

            <Field label="Date and time" error={error || undefined}>
              <Input
                type="datetime-local"
                value={dateTime}
                invalid={!!error}
                autoFocus
                onChange={(e) => {
                  setDateTime(e.target.value);
                  setError('');
                }}
                style={{ height: 'var(--size-control-lg)' }}
              />
            </Field>
          </>
        )}

        <div className="eg-field">
          <span className="eg-field-label">Repeat</span>
          <SegmentedControl
            full
            label="Repeat"
            value={repeatType}
            onChange={(v) => {
              setRepeatType(v);
              setError('');
            }}
            options={[
              { id: 'once', label: 'Once' },
              { id: 'hourly', label: 'Hourly' },
              { id: 'daily', label: 'Daily' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'cron', label: 'Cron' },
            ]}
          />
          <span className="eg-field-help">
            {repeatType === 'once'
              ? 'Runs once at the time above.'
              : repeatType === 'cron'
                ? 'Evaluated every minute by the Bridge daemon while running, with catch-up on reconnect.'
                : `Runs ${repeatType}, starting at the time above (persisted by Bridge daemon).`}
          </span>
        </div>

        {repeatType === 'cron' && (
          <Field label="Cron expression (5-field)" help="minute hour day-of-month month day-of-week (e.g. */30 9-17 * * 1-5)" error={error || undefined}>
            <Input
              mono
              value={customCron}
              invalid={!!error}
              onChange={(e) => {
                setCustomCron(e.target.value);
                setError('');
              }}
              placeholder="0 9 * * 1-5"
            />
          </Field>
        )}

        {history.length > 0 && (
          <div className="eg-field">
            <span className="eg-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon icon={Clock} size="sm" />
              Recent runs
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {history.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12,
                    color: 'var(--ink-subtle)',
                  }}
                >
                  <span className="eg-mono">{new Date(entry.recordedAt).toLocaleString()}</span>
                  <Badge tone={entry.status === 'failed' || entry.status === 'missed' ? 'warning' : 'success'}>{entry.status}</Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </Dialog>
  );
};
